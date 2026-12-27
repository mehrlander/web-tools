"""Register, create, or remove one canonical task in an already converted repository.

Refresh through normal repository sync before selecting a full local commit, or
intentionally select a known commit. This helper never fetches, switches an
existing checkout, reuses a retained task-name/history slot, or removes
logical-default-main or protected-original-anchor members.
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
import workspace_activity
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


def _worktree_entries(main):
    """Parse git worktree list --porcelain -z output without requiring >=2 entries."""
    text = _git(main, 'worktree', 'list', '--porcelain', '-z', strip=False)
    if not isinstance(text, str) or len(text.encode('utf-8')) > family.MAX_METADATA_BYTES:
        raise TaskError('git-unavailable')
    result = []
    for group in text.split('\0\0'):
        if not group:
            continue
        row = {}
        for field in group.split('\0'):
            if not field:
                continue
            key, separator, value = field.partition(' ')
            if key in row:
                raise TaskError('git-unavailable')
            row[key] = value if separator else True
        if 'worktree' not in row or not isinstance(row['worktree'], str):
            raise TaskError('git-unavailable')
        result.append(row)
    return result


def _registered_member(record, relative):
    """Resolve and validate the registered task-worktree member entry."""
    if record.get('_ordinary'):
        return None
    matches = [value for value in record['members'] if value['path'].casefold() == relative.casefold()]
    if not matches:
        raise TaskError('task-not-registered')
    member = matches[0]
    if member['role'] != 'task-worktree' or member['administrativeId'] is None:
        raise TaskError('protected-member')
    return member


def _prepare_removal_patch(root, document, record, relative):
    """Build the layout patch removing the task member while retaining aliases."""
    if record.get('_ordinary'):
        return None, None, False
    remaining = [deepcopy(value) for value in record['members'] if value['path'].casefold() != relative.casefold()]
    aliases = {value['path']: document['aliases'][value['path']] for value in record['members']
               if value['role'] != 'protected-original-anchor'}
    if len(remaining) >= 2:
        candidate = deepcopy(record)
        candidate['members'] = remaining
        demoted = False
    elif (len(remaining) == 1 and remaining[0]['role'] == 'logical-default-main'
          and remaining[0]['administrativeId'] is None):
        candidate = None
        demoted = True
    else:
        raise TaskError('protected-member')
    owner = 'task-' + uuid.uuid4().hex
    patch = layout.prepare_family_layout_patch(root, document, candidate, aliases,
                                               store_identity=record['storeIdentity'], owner=owner)
    return patch, owner, demoted


def _check_clean_worktree(destination):
    """Verify the worktree is not the current directory and has no local edits or index flags."""
    try:
        cwd = Path.cwd().resolve()
    except OSError:
        cwd = None
    if cwd is not None and (cwd == destination or destination in cwd.parents):
        raise TaskError('current-working-directory')
    status = _git(destination, 'status', '--porcelain=v2', '--untracked-files=all', '--ignore-submodules=none', strip=False)
    if status:
        raise TaskError('local-changes')
    sparse = _run(destination, 'config', '--bool', 'core.sparseCheckout')
    if sparse is None or sparse.returncode not in (0, 1):
        raise TaskError('git-unavailable')
    if sparse.returncode == 0 and sparse.stdout.strip().casefold() == 'true':
        raise TaskError('sparse-checkout')
    flags = _git(destination, 'ls-files', '-v', '-z', strip=False)
    if any(row and (row[0] == 'S' or row[0].islower()) for row in flags.split('\0')):
        raise TaskError('index-flags')
    ignored = _git(destination, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z', strip=False)
    return sum(1 for entry in ignored.split('\0') if entry)


def _is_commit_ref(main, ref):
    result = _run(main, 'rev-parse', '--verify', '--quiet', ref + '^{commit}')
    if result is None or result.returncode not in (0, 1):
        raise TaskError('git-unavailable')
    return result.returncode == 0


def _is_ancestor(main, commit, target_ref):
    result = _run(main, 'merge-base', '--is-ancestor', commit, target_ref)
    if result is None or result.returncode not in (0, 1):
        raise TaskError('git-unavailable')
    return result.returncode == 0


def _resolve_default_ref(main):
    """Resolve the remote default branch ref without performing network fetches."""
    symbolic = _run(main, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD')
    if symbolic is None or symbolic.returncode not in (0, 1):
        raise TaskError('git-unavailable')
    if symbolic.returncode == 0:
        ref = symbolic.stdout.strip()
        if ref.startswith('refs/remotes/origin/') and _is_commit_ref(main, ref):
            return ref
    for candidate in ('refs/remotes/origin/main', 'refs/remotes/origin/master'):
        if _is_commit_ref(main, candidate):
            return candidate
    raise TaskError('inclusion-unverified')


def _check_inclusion(main, destination, *, allow_unmerged):
    """Verify HEAD is reachable from the remote default branch or (when allowed) a remote branch."""
    head = _git(destination, 'rev-parse', '--verify', 'HEAD^{commit}')
    if not SHA.fullmatch(head):
        raise TaskError('git-unavailable')
    symbolic = _run(destination, 'symbolic-ref', '--quiet', '--short', 'HEAD')
    if symbolic is None or symbolic.returncode not in (0, 1):
        raise TaskError('git-unavailable')
    branch = symbolic.stdout.strip() if symbolic.returncode == 0 else None
    default_ref = _resolve_default_ref(main)
    if _is_ancestor(main, head, default_ref):
        return {'head': head, 'branch': branch, 'inclusion': 'default-branch', 'verifiedRef': default_ref}
    if not allow_unmerged:
        raise TaskError('unmerged-commits')
    candidates = []
    if branch:
        specific = 'refs/remotes/origin/' + branch
        if _is_commit_ref(main, specific):
            candidates.append(specific)
    refs_text = _git(main, 'for-each-ref', '--format=%(refname)', 'refs/remotes/origin', strip=False)
    for ref in refs_text.splitlines():
        if ref and ref != 'refs/remotes/origin/HEAD' and ref not in candidates:
            if _is_commit_ref(main, ref):
                candidates.append(ref)
    for ref in candidates:
        if _is_ancestor(main, head, ref):
            return {'head': head, 'branch': branch, 'inclusion': 'remote-branch', 'verifiedRef': ref}
    raise TaskError('unpushed-commits')


def _check_activity(destination, state, profile, activity_probe):
    """Refuse removal if local provider or process evidence shows active or uncertain work."""
    try:
        result = activity_probe(destination, profile) if activity_probe is not None else workspace_activity.probe(destination, profile, state=state)
    except Exception:
        raise TaskError('activity-unavailable') from None
    if not isinstance(result, dict) or result.get('allow') is not True:
        reason = result.get('reason') if isinstance(result, dict) else None
        raise TaskError(reason if reason in workspace_activity.REASONS else 'activity-uncertain')


def remove_task(root, state, repository, task, *, dry_run=False, allow_unmerged=False, delete_branch=False,
                profile=None, activity_probe=None, checkpoint=None):
    """Safely remove one canonical task worktree and update workspace-layout.json."""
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
            fresh = _context(root, state, repository, task)
            if fresh[:7] != (root, state, document, key, record, main, common):
                raise TaskError('family-changed')
            writer.check_mutation(root, state, writer.checkout_context(main, git=_git), lease)
            name = record['repository'].split('/')[-1]
            relative = destination.relative_to(root).as_posix()
            if destination == main or relative != name + '/worktrees/' + task:
                raise TaskError('protected-member')
            registered = _registered_member(record, relative)
            listing = _worktree_entries(main)
            matches = [row for row in listing
                       if _native_reference(row['worktree'], main, missing=True) == destination]
            if registered is not None and not os.path.lexists(destination):
                admin_dir = common / 'worktrees' / registered['administrativeId']
                if not os.path.lexists(admin_dir) and not matches:
                    patch, owner, demoted = _prepare_removal_patch(root, document, record, relative)
                    if dry_run:
                        return {'state': 'ready', 'outcome': 'dry-run-reconcile', 'path': relative,
                                'repository': record['repository'], 'familyDemoted': demoted, 'receipt': None}
                    if patch is not None:
                        current = layout.load_layout_document(root, state)
                        updated = layout.apply_family_layout_patch(root, current, patch, owner=owner)
                        migration._atomic_json(state / 'workspace-layout.json', updated)
                    return {'state': 'ready', 'outcome': 'reconciled', 'path': relative,
                            'repository': record['repository'], 'familyDemoted': demoted, 'receipt': None}
                raise TaskError('worktree-prunable')
            if not os.path.lexists(destination):
                raise TaskError('task-not-found')
            if len(matches) != 1:
                raise TaskError('task-registration-unavailable')
            if 'locked' in matches[0]:
                raise TaskError('worktree-locked')
            if 'prunable' in matches[0]:
                raise TaskError('worktree-prunable')
            observed = _member(root, record, common, destination)
            if registered is not None:
                writer.check_mutation(root, state, writer.checkout_context(destination, git=_git), lease)
                if observed['administrativeId'].casefold() != registered['administrativeId'].casefold():
                    raise TaskError('task-identity-changed')
                if ('taskRegistration' in registered
                        and registered['taskRegistration'] != observed['taskRegistration']):
                    raise TaskError('task-identity-changed')
            ignored_count = _check_clean_worktree(destination)
            info = _check_inclusion(main, destination, allow_unmerged=allow_unmerged)
            _check_activity(destination, state, profile, activity_probe)
            patch, owner, demoted = _prepare_removal_patch(root, document, record, relative)
            if dry_run:
                return {'state': 'ready', 'outcome': 'dry-run', 'path': relative,
                        'repository': record['repository'], 'head': info['head'], 'branch': info['branch'],
                        'inclusion': info['inclusion'], 'verifiedRef': info['verifiedRef'],
                        'ignoredEntries': ignored_count, 'familyDemoted': demoted, 'receipt': None}
            receipts = state / 'workspace-task-receipts'
            receipts.mkdir(exist_ok=True)
            migration._plain_directory(receipts)
            identifier = uuid.uuid4().hex
            receipt_path = receipts / (identifier + '.json')
            hooks = receipts / (identifier + '.hooks')
            hooks.mkdir()
            receipt = {'schemaVersion': 1, 'kind': 'workspace-task-removal', 'phase': 'intent',
                       'recordedAt': datetime.now(timezone.utc).isoformat(), 'repository': record['repository'],
                       'root': str(root), 'rootIdentity': writer.store_identity(root), 'storeIdentity': record['storeIdentity'],
                       'path': relative, 'branch': info['branch'], 'head': info['head'],
                       'inclusion': info['inclusion'], 'verifiedRef': info['verifiedRef'],
                       'hooksDirectory': str(hooks)}
            migration._atomic_json(receipt_path, receipt)
            _checkpoint(checkpoint, 'before-remove', root, state)
            writer.check_mutation(root, state, writer.checkout_context(main, git=_git), lease)
            if any(hooks.iterdir()):
                raise TaskError('removal-hooks-unavailable')
            result = _run(main, '-c', 'core.hooksPath=' + str(hooks), 'worktree', 'remove', '--', str(destination))
            if result is None or result.returncode != 0 or os.path.lexists(destination):
                raise TaskError('removal-unconfirmed-retained')
            receipt['phase'] = 'removed-unupdated'
            migration._atomic_json(receipt_path, receipt)
            _checkpoint(checkpoint, 'removed', root, state)
            if patch is not None:
                current = layout.load_layout_document(root, state)
                updated = layout.apply_family_layout_patch(root, current, patch, owner=owner)
                migration._atomic_json(state / 'workspace-layout.json', updated)
            branch_deleted = False
            if (delete_branch and info['branch'] and BRANCH.fullmatch(info['branch'])
                    and info['inclusion'] == 'default-branch'):
                branch_result = _run(main, 'branch', '-d', '--', info['branch'])
                branch_deleted = bool(branch_result is not None and branch_result.returncode == 0)
            receipt['phase'] = 'completed'
            receipt['branchDeleted'] = branch_deleted
            migration._atomic_json(receipt_path, receipt)
            return {'state': 'ready', 'outcome': 'removed', 'path': relative,
                    'repository': record['repository'], 'head': info['head'], 'branch': info['branch'],
                    'branchDeleted': branch_deleted, 'inclusion': info['inclusion'],
                    'verifiedRef': info['verifiedRef'], 'ignoredEntries': ignored_count,
                    'familyDemoted': demoted, 'receipt': str(receipt_path)}
    except (TaskError, writer.WriterBlocked, layout.LayoutError, migration.MigrationError,
            repository_sync.Blocked, OSError, ValueError, TypeError, KeyError, StopIteration) as error:
        reason = getattr(error, 'reason', None) or ('workspace-layout-unavailable' if isinstance(error, layout.LayoutError)
                                                  else 'task-operation-unavailable')
        answer = {'state': 'blocked', 'reason': reason}
        if receipt is not None:
            answer['receipt'] = str(receipt_path)
            if receipt.get('phase') == 'removed-unupdated':
                answer['retry'] = {'operation': 'remove', 'repository': repository, 'task': task}
            elif destination is not None:
                answer['retainedPath'] = str(destination)
        return answer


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
    remove = commands.add_parser('remove', help='Safely remove a clean, idle, merged task worktree and update layout.')
    remove.add_argument('--dry-run', action='store_true', help='Verify safety checks and layout patch without mutating Git or disk.')
    remove.add_argument('--allow-unmerged', action='store_true', help='Allow removal when HEAD is pushed to a remote branch on origin.')
    remove.add_argument('--delete-branch', action='store_true', help='Delete the merged local assistant branch with git branch -d.')
    args = parser.parse_args(argv)
    if args.operation == 'create':
        value = create_task(args.root, args.state, args.repository, args.task, commit=args.commit, branch=args.branch)
    elif args.operation == 'remove':
        value = remove_task(args.root, args.state, args.repository, args.task,
                            dry_run=args.dry_run, allow_unmerged=args.allow_unmerged, delete_branch=args.delete_branch)
    else:
        value = register_task(args.root, args.state, args.repository, args.task)
    print(json.dumps(value, sort_keys=True))
    return 0 if value['state'] == 'ready' else 2


if __name__ == '__main__':
    raise SystemExit(main())
