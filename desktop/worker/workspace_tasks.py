"""Register or create one canonical task in an already converted repository.

Refresh through normal repository sync before selecting a full local commit, or
intentionally select a known commit. This helper never fetches, removes a task,
switches an existing checkout, or reuses a retained task-name/history slot.
"""
from contextlib import ExitStack
from copy import deepcopy
from datetime import datetime, timezone
import argparse
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import uuid

from repository_process import GIT_EXECUTABLE, run_bounded
import repository_sync
import workspace_family as family
import workspace_family_migration as family_migration
import workspace_layout as layout
import workspace_migration as migration
import workspace_writer as writer


MAX_MEMBERS = 256
SHA = re.compile(r'(?:[a-f0-9]{40}|[a-f0-9]{64})\Z')
BRANCH = re.compile(r'(?:codex|gemini|claude|grok)/[A-Za-z0-9][A-Za-z0-9._-]{0,99}\Z')
RESERVED = re.compile(r'(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?\Z', re.I)


class TaskError(Exception):
    def __init__(self, reason):
        super().__init__(reason)
        self.reason = reason


def _run(path, *args, input=None):
    redirects = {'GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
                 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
                 'GIT_NAMESPACE', 'GIT_EXEC_PATH', 'GIT_PREFIX', 'GIT_SUPER_PREFIX',
                 'GIT_CEILING_DIRECTORIES', 'GIT_REPLACE_REF_BASE', 'GIT_ATTR_SOURCE', 'GIT_ATTR_NOSYSTEM'}
    env = {key: value for key, value in os.environ.items()
           if key.upper() not in redirects and not key.upper().startswith(('GIT_CONFIG', 'GIT_TRACE'))}
    env.update(GIT_OPTIONAL_LOCKS='0', GIT_NO_LAZY_FETCH='1', GIT_TERMINAL_PROMPT='0', GCM_INTERACTIVE='Never')
    return run_bounded([GIT_EXECUTABLE, '--no-optional-locks', '-c', 'core.fsmonitor=false',
                        '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-C', str(path), *args],
                       env=env, input=input, timeout=600, max_output=4_194_304)


def _git(path, *args, **kwargs):
    result = _run(path, *args, input=kwargs.get('input'))
    if result is None or result.returncode != 0:
        raise TaskError('git-unavailable')
    return result.stdout.strip() if kwargs.get('strip', True) else result.stdout


def _context(root, state, repository, task):
    root = migration._plain_directory(migration._raw_absolute(root))
    state = migration._directory_path(migration._raw_absolute(state))
    if state == root or root in state.parents:
        raise TaskError('state-inside-estate')
    if (not isinstance(repository, str) or not writer.REPOSITORY.fullmatch(repository)
            or not isinstance(task, str) or not migration.NAME.fullmatch(task)
            or task.endswith('.') or RESERVED.fullmatch(task)):
        raise TaskError('invalid-task-name')
    document = layout.load_layout_document(root, state)
    matches = [(key, record) for key, record in document.get('families', {}).items()
               if record['repository'].casefold() == repository.casefold()]
    if len(matches) > 1:
        raise TaskError('converted-family-required')
    if matches:
        key, record = matches[0]
    else:
        # Ordinary conversions already have stable main aliases. They need no
        # family promotion to admit another task through the frozen protocol.
        name = repository.split('/')[-1]
        if document['aliases'].get(name + '/main') != name:
            raise TaskError('converted-repository-required')
        main = migration._plain_directory(root / name / 'main')
        context = writer.checkout_context(main, git=_git)
        if (context['common'] != main / '.git' or context['admin'] != context['common']
                or context['repository'] != repository.casefold()
                or any(family_id == writer.store_key(context['identity']) for family_id in document.get('families', {}))
                or _git(main, 'symbolic-ref', '--quiet', 'HEAD').strip() != 'refs/heads/main'):
            raise TaskError('ordinary-main-required')
        key = writer.store_key(context['identity'])
        record = {'repository': repository, 'storeIdentity': context['identity'], 'commonPath': name + '/main/.git',
                  'members': [{'path': name + '/main', 'role': 'logical-default-main',
                               'originalPath': name, 'administrativeId': None}], '_ordinary': True}
    name = record['repository'].split('/')[-1]
    container = migration._plain_directory(root / name)
    if os.path.lexists(container / '.git'):
        raise TaskError('container-is-checkout')
    tasks = migration._directory_path(container / 'worktrees')
    if tasks.exists() and os.path.lexists(tasks / '.git'):
        raise TaskError('nested-checkout')
    destination = tasks / task
    if migration._directory_path(destination) != destination:
        raise TaskError('task-path-alias')
    common = migration._plain_directory(root / record['commonPath'])
    if writer.store_identity(common) != record['storeIdentity'] or writer.store_key(record['storeIdentity']) != key:
        raise TaskError('family-store-changed')
    main = migration._plain_directory(root / next(member['path'] for member in record['members']
                                                 if member['role'] == 'logical-default-main'))
    return root, state, document, key, record, main, common, destination


def _native_reference(text, base, *, file=False, missing=False):
    if (not isinstance(text, str) or not text or len(text) > 4096
            or any(ord(character) < 32 for character in text)):
        raise TaskError('metadata-pointer-invalid')
    normalized = text.replace('\\', '/')
    # Cross-OS pointer interpretation is deliberately not an alias policy here.
    if (os.name == 'nt' and normalized.startswith('/')
            or os.name != 'nt' and re.match(r'^[A-Za-z]:/', normalized)):
        raise TaskError('foreign-pointer-dialect')
    path = Path(normalized)
    if not path.is_absolute():
        path = base / path
    if file:
        if path.name != '.git':
            raise TaskError('metadata-pointer-invalid')
        return migration._plain_directory(path.parent) / '.git'
    return migration._directory_path(path) if missing else migration._plain_directory(path)


def _member(root, record, common, destination):
    destination = migration._plain_directory(destination)
    context = writer.checkout_context(destination, git=_git)
    if (context['common'] != common or context['identity'] != record['storeIdentity']
            or context['repository'] != record['repository'].casefold()):
        raise TaskError('foreign-task-store')
    admin = context['admin']
    if admin.parent != common / 'worktrees' or not migration.NAME.fullmatch(admin.name):
        raise TaskError('task-admin-invalid')
    evidence = family._Evidence()
    _, marker = evidence.text(destination / '.git', limit=4096)
    if not marker.startswith('gitdir: ') or _native_reference(marker[8:], destination) != admin:
        raise TaskError('task-marker-mismatch')
    _, reciprocal = evidence.text(admin / 'gitdir', limit=4096)
    if _native_reference(reciprocal, admin, file=True) != destination / '.git':
        raise TaskError('task-reciprocal-mismatch')
    _, reference = evidence.text(admin / 'commondir', limit=4096)
    if _native_reference(reference, admin) != common:
        raise TaskError('task-common-mismatch')
    if family._operations(admin) or family._operations(common):
        raise TaskError('git-operation')
    listing = family._listing(_git(destination, 'worktree', 'list', '--porcelain', '-z', strip=False))
    matches = [row for row in listing
               if _native_reference(row['worktree'], destination, missing=True) == destination]
    if len(matches) != 1 or any(key in matches[0] for key in ('locked', 'prunable')):
        raise TaskError('task-registration-unavailable')
    evidence.verify()
    return {'path': destination.relative_to(root).as_posix(), 'role': 'task-worktree',
            'originalPath': destination.relative_to(root).as_posix(), 'administrativeId': admin.name,
            'taskRegistration': {'schemaVersion': 1, 'checkoutIdentity': writer.store_identity(destination),
                                 'administrativeIdentity': writer.store_identity(admin)}}


def _slot(document, record, relative, member=None):
    selected = [value for value in record['members'] if value['path'].casefold() == relative.casefold()]
    aliases = document['aliases']
    retained = any(path.casefold() == relative.casefold() or old.casefold() == relative.casefold()
                   for path, old in aliases.items())
    if selected or retained:
        if (member is not None and len(selected) == 1 and selected[0] == member
                and aliases.get(relative) == relative):
            return True
        raise TaskError('task-name-retained')
    if member is not None and any(value['administrativeId'] is not None
            and value['administrativeId'].casefold() == member['administrativeId'].casefold()
            for value in record['members']):
        raise TaskError('task-admin-retained')
    if len(record['members']) >= MAX_MEMBERS:
        raise TaskError('family-capacity')
    return False


def _checkpoint(callback, phase, root, state):
    if callback is None:
        return
    temporary = migration._plain_directory(Path(tempfile.gettempdir()).absolute())
    parents = [path for path in root.parents if path.name.startswith('workspace-task-fixture-')]
    if len(parents) != 1 or parents[0].parent != temporary or parents[0] not in state.parents:
        raise TaskError('fixture-seam-refused')
    callback(phase)


def _register(root, state, document, record, main, common, destination, lease, checkpoint):
    member = _member(root, record, common, destination)
    if _slot(document, record, member['path'], member):
        return 'already-registered'
    if record.get('_ordinary'):
        writer.check_mutation(root, state, writer.checkout_context(destination, git=_git), lease)
        return 'registration-not-required'
    candidate = deepcopy(record)
    candidate['members'].append(member)
    aliases = {value['path']: document['aliases'][value['path']] for value in record['members']
               if value['role'] != 'protected-original-anchor'}
    aliases[member['path']] = member['path']
    owner = 'task-' + uuid.uuid4().hex
    patch = layout.prepare_family_layout_patch(root, document, candidate, aliases,
                                               store_identity=record['storeIdentity'], owner=owner)
    _checkpoint(checkpoint, 'before-registration', root, state)
    if _member(root, record, common, destination) != member:
        raise TaskError('task-identity-changed')
    writer.check_mutation(root, state, writer.checkout_context(main, git=_git), lease)
    current = layout.load_layout_document(root, state)
    updated = layout.apply_family_layout_patch(root, current, patch, owner=owner)
    migration._atomic_json(state / 'workspace-layout.json', updated)
    writer.check_mutation(root, state, writer.checkout_context(destination, git=_git), lease)
    return 'registered'


def _creation_configuration(main, common, commit):
    values, filters = {}, {}
    for row in _git(main, 'config', '--null', '--list', strip=False).split('\0'):
        if row:
            key, separator, value = row.partition('\n')
            if not separator:
                raise TaskError('configuration-unavailable')
            values.setdefault(key.casefold(), []).append(value)
            driver = re.fullmatch(r'filter\.(.+)\.(smudge|process|required)', key, re.I)
            if driver:
                # Git subsection names are case-sensitive, unlike section and
                # variable names. Never case-fold an actual filter driver name.
                filters.setdefault(driver[1], {}).setdefault(driver[2].casefold(), []).append(value)
    false = ('', 'false', 'no', 'off', '0')
    if any(key.startswith(('include.', 'includeif.')) for key in values):
        # Even an inactive directive can select another filter when gitdir or
        # branch changes in the new task. Existing-task registration is available
        # after a normal, independently managed checkout in this unsupported case.
        raise TaskError('included-configuration-unsupported')
    if (any(any(value.casefold() not in false for value in values.get(key, []))
            for key in ('core.bare', 'core.sparsecheckout', 'extensions.worktreeconfig'))
            or any(key in values for key in ('core.worktree', 'extensions.relativeworktrees', 'extensions.partialclone'))
            or any(key.endswith('.promisor') for key in values)):
        raise TaskError('special-git-configuration')
    for value in values.get('core.attributesfile', []):
        if not Path(value).is_absolute() and not value.startswith('~/'):
            raise TaskError('checkout-attributes-context-unsupported')
    # info/attributes is common-store metadata in the supported native layout.
    # Refuse a different mapping or redirected metadata instead of assuming the
    # main checkout's attribute context predicts another administration layout.
    attribute_file = Path(_git(main, 'rev-parse', '--path-format=absolute', '--git-path', 'info/attributes'))
    if (not attribute_file.is_absolute() or attribute_file.name != 'attributes'
            or migration._directory_path(attribute_file.parent) / attribute_file.name != common / 'info/attributes'):
        raise TaskError('checkout-attributes-context-unsupported')
    if os.path.lexists(attribute_file):
        info = attribute_file.lstat()
        if not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 0x400:
            raise TaskError('checkout-attributes-context-unsupported')
    # A global filter definition alone does not imply execution. Query the
    # actual commit's effective attributes without opening working-file bytes.
    if filters:
        names = _git(main, 'ls-tree', '-r', '-z', '--name-only', commit, strip=False)
        if not names.endswith('\0') or '\ufffd' in names:
            raise TaskError('attributes-unavailable')
        expected = names.split('\0')[:-1]
        attributes = _git(main, 'check-attr', '-z', '--source=' + commit, 'filter', '--stdin', input=names, strip=False)
        fields = attributes.split('\0')
        if (fields[-1] != '' or (len(fields) - 1) != 3 * len(expected)
                or fields[:-1:3] != expected):
            raise TaskError('attributes-unavailable')
        for index in range(0, len(fields) - 1, 3):
            _, attribute, driver = fields[index:index + 3]
            if attribute != 'filter':
                raise TaskError('attributes-unavailable')
            configured = filters.get(driver, {})
            # These outputs can also be literal driver names. If a matching
            # driver exists, ambiguity must not authorize running its command.
            if (any(configured.get(name) for name in ('smudge', 'process'))
                    or any(value.casefold() not in false for value in configured.get('required', []))):
                raise TaskError('checkout-filter-required')


def _operate(root, state, repository, task, *, commit=None, branch=None, checkpoint=None):
    receipt = receipt_path = None
    destination = None
    try:
        family_migration._unsafe_environment()
        root, state, document, key, record, main, common, destination = _context(root, state, repository, task)
        _checkpoint(checkpoint, 'validate', root, state)
        with ExitStack() as stack:
            stack.enter_context(migration._transaction(state))
            dispatch = stack.enter_context(writer.dispatch_lease(root, state))
            lease = stack.enter_context(writer.family_writer_lock(state, record['storeIdentity'], dispatch=dispatch))
            stack.enter_context(repository_sync._lock(state, common))
            # Recheck state, namespace and main's actual common/admin identity after admission.
            fresh = _context(root, state, repository, task)
            if fresh[:7] != (root, state, document, key, record, main, common):
                raise TaskError('family-changed')
            writer.check_mutation(root, state, writer.checkout_context(main, git=_git), lease)
            if commit is not None:
                if not isinstance(commit, str) or not SHA.fullmatch(commit) or not isinstance(branch, str) or not BRANCH.fullmatch(branch):
                    raise TaskError('invalid-create-source')
                relative = destination.relative_to(root).as_posix()
                _slot(document, record, relative)
                if os.path.lexists(destination):
                    raise TaskError('task-path-exists')
                if _git(main, 'rev-parse', '--verify', commit + '^{commit}').strip() != commit:
                    raise TaskError('commit-unavailable')
                _git(main, 'check-ref-format', '--branch', branch)
                exists = _run(main, 'show-ref', '--verify', '--quiet', 'refs/heads/' + branch)
                if exists is None or exists.returncode not in (0, 1):
                    raise TaskError('git-unavailable')
                if exists.returncode == 0:
                    raise TaskError('branch-exists')
                _creation_configuration(main, common, commit)
                for path in (common / 'objects/info/alternates', common / 'modules', main / '.gitmodules'):
                    if os.path.lexists(path):
                        raise TaskError('special-git-configuration')
                receipts = state / 'workspace-task-receipts'
                receipts.mkdir(exist_ok=True)
                migration._plain_directory(receipts)
                identifier = uuid.uuid4().hex
                receipt_path = receipts / (identifier + '.json')
                hooks = receipts / (identifier + '.hooks')
                hooks.mkdir()
                receipt = {'schemaVersion': 1, 'kind': 'workspace-task-creation', 'phase': 'intent',
                           'recordedAt': datetime.now(timezone.utc).isoformat(), 'repository': record['repository'],
                           'root': str(root), 'rootIdentity': writer.store_identity(root), 'storeIdentity': record['storeIdentity'],
                           'path': relative, 'branch': branch, 'commit': commit, 'hooksDirectory': str(hooks)}
                migration._atomic_json(receipt_path, receipt)
                destination.parent.mkdir(exist_ok=True)
                migration._plain_directory(destination.parent)
                if any(hooks.iterdir()):
                    raise TaskError('creation-hooks-unavailable')
                result = _run(main, '-c', 'worktree.useRelativePaths=false', '-c', 'core.hooksPath=' + str(hooks),
                              'worktree', 'add', '--no-track', '-b', branch, '--', str(destination), commit)
                if result is None or result.returncode != 0:
                    raise TaskError('creation-unconfirmed-retained')
                receipt['phase'] = 'created-unregistered'
                migration._atomic_json(receipt_path, receipt)
                _checkpoint(checkpoint, 'created', root, state)
            elif branch is not None:
                raise TaskError('invalid-create-source')
            outcome = _register(root, state, document, record, main, common, destination, lease, checkpoint)
            if receipt is not None:
                receipt['phase'] = 'registered'
                migration._atomic_json(receipt_path, receipt)
            return {'state': 'ready', 'outcome': outcome, 'path': destination.relative_to(root).as_posix(),
                    'repository': record['repository'], 'receipt': str(receipt_path) if receipt_path else None}
    except (TaskError, writer.WriterBlocked, layout.LayoutError, migration.MigrationError,
            repository_sync.Blocked, OSError, ValueError, TypeError, KeyError, StopIteration) as error:
        reason = getattr(error, 'reason', None) or ('workspace-layout-unavailable' if isinstance(error, layout.LayoutError)
                                                  else 'task-operation-unavailable')
        answer = {'state': 'blocked', 'reason': reason}
        if receipt is not None:
            answer.update(receipt=str(receipt_path), retainedPath=str(destination), retainedBranch=branch,
                          retry={'operation': 'register', 'repository': repository, 'task': task},
                          materialPolicy='Retain the path and branch. No automatic deletion or rollback.')
        return answer


def register_task(root, state, repository, task, *, checkpoint=None):
    return _operate(root, state, repository, task, checkpoint=checkpoint)


def create_task(root, state, repository, task, *, commit, branch, checkpoint=None):
    return _operate(root, state, repository, task, commit=commit, branch=branch, checkpoint=checkpoint)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--state', type=Path, required=True)
    parser.add_argument('--repository', required=True)
    parser.add_argument('--task', required=True, help='One new canonical task name; retained names are not reusable.')
    commands = parser.add_subparsers(dest='operation', required=True)
    commands.add_parser('register', help='Register an existing canonical linked worktree, retaining its contents.')
    create = commands.add_parser('create', help='Use a full local commit after normal repository sync; never fetches.')
    create.add_argument('--commit', required=True)
    create.add_argument('--branch', required=True, help='A new codex/, gemini/, claude/ or grok/ branch with one name.')
    args = parser.parse_args(argv)
    if args.operation == 'create':
        value = create_task(args.root, args.state, args.repository, args.task, commit=args.commit, branch=args.branch)
    else:
        value = register_task(args.root, args.state, args.repository, args.task)
    print(json.dumps(value, sort_keys=True))
    return 0 if value['state'] == 'ready' else 2


if __name__ == '__main__':
    raise SystemExit(main())
