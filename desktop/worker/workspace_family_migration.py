"""Journal one supported linked family without discarding local material.

The original checkout remains the permanent Git-store anchor. Native execution,
runtime coordination, typed layout roles and fresh provider activity are separate
requirements. Plans from the read-only readiness collector are not apply plans.
"""
from contextlib import ExitStack
from datetime import datetime, timezone
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
import time
import uuid

import repositories
import repository_sync
import workspace_family as family
import workspace_layout
import workspace_migration as ordinary


SCHEMA = 1
PLAN_KIND = 'workspace-family-migration-plan'
JOURNAL_KIND = 'workspace-family-migration-journal'
MAX_MEMBERS = 32
MAX_ENTRIES = 250_000
MAX_SECONDS = 120
MAX_FILE_BYTES = 64 * 1024 * 1024
MAX_JOURNAL_BYTES = 4 * 1024 * 1024
MAX_PLAN_AGE = 900
TERMINAL = ('complete', 'rolled-back')
MigrationError = ordinary.MigrationError


def _git(path, *args, runner=None):
    result = (runner or repositories.git)(path, *args, strip=False,
                                         timeout=600 if 'repair' in args else 60)
    if not isinstance(result, str):
        raise MigrationError('git-unavailable')
    return result


def _file(path, *, optional=False):
    path = Path(path)
    ordinary._directory_path(path.parent)
    try:
        before = path.lstat()
    except FileNotFoundError:
        if optional:
            return {'exists': False}, None
        raise MigrationError('metadata-file-missing') from None
    if (not stat.S_ISREG(before.st_mode) or stat.S_ISLNK(before.st_mode)
            or getattr(before, 'st_file_attributes', 0) & 0x400 or before.st_size > MAX_FILE_BYTES):
        raise MigrationError('metadata-file-unsafe')
    with path.open('rb') as stream:
        raw = stream.read(MAX_FILE_BYTES + 1)
    after = path.lstat()
    signature = lambda value: (value.st_dev, value.st_ino, value.st_size, value.st_mtime_ns,
                               value.st_mode, getattr(value, 'st_file_attributes', 0))
    if len(raw) > MAX_FILE_BYTES or signature(before) != signature(after) or not before.st_ino:
        raise MigrationError('metadata-changed')
    return {'exists': True, 'identity': [before.st_dev, before.st_ino], 'bytes': len(raw),
            'sha256': hashlib.sha256(raw).hexdigest(), 'mode': stat.S_IMODE(before.st_mode),
            'attributes': getattr(before, 'st_file_attributes', 0)}, raw


def _tree(path, *, skip_git=False, excluded=()):
    """Names/stat identities only. Working-file contents are never opened."""
    path = ordinary._plain_directory(path)
    started, rows, queue = time.monotonic(), [], [path]
    excluded = set(excluded)
    while queue:
        current = queue.pop()
        with os.scandir(current) as entries:
            for entry in entries:
                if len(rows) >= MAX_ENTRIES or time.monotonic() - started > MAX_SECONDS:
                    raise MigrationError('inventory-limit')
                item = Path(entry.path)
                relative = item.relative_to(path).as_posix()
                if (skip_git and relative.casefold() == '.git') or relative in excluded:
                    continue
                value = entry.stat(follow_symlinks=False)
                if stat.S_ISLNK(value.st_mode) or getattr(value, 'st_file_attributes', 0) & 0x400:
                    raise MigrationError('linked-content-requires-review')
                if stat.S_ISDIR(value.st_mode):
                    kind = 'directory'
                    queue.append(item)
                elif stat.S_ISREG(value.st_mode):
                    kind = 'file'
                else:
                    raise MigrationError('unsupported-content-type')
                rows.append([relative, kind, value.st_dev, value.st_ino,
                             value.st_size if kind == 'file' else 0,
                             value.st_mtime_ns if kind == 'file' else 0,
                             stat.S_IMODE(value.st_mode), getattr(value, 'st_file_attributes', 0)])
    return {'entries': len(rows), 'digest': ordinary._digest(sorted(rows))}


def _unsafe_environment():
    names = {'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY',
             'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CEILING_DIRECTORIES', 'GIT_NAMESPACE',
             'GIT_PREFIX', 'GIT_SUPER_PREFIX', 'GIT_REPLACE_REF_BASE', 'GIT_EXEC_PATH'}
    if any(name.upper() in names or name.upper().startswith('GIT_CONFIG') for name in os.environ):
        raise MigrationError('unsafe-git-environment')


def _effective_config(path, *, runner=None, moving_roots=()):
    text = _git(path, 'config', '--null', '--list', runner=runner)
    values = {}
    for row in text.split('\0'):
        if not row:
            continue
        key, separator, value = row.partition('\n')
        if not separator or not key or len(key) > 4096 or any(ord(character) < 32 for character in key):
            raise MigrationError('configuration-unavailable')
        values.setdefault(key.casefold(), []).append(value)
    false = ('false', 'no', 'off', '0', '')
    for key in ('core.bare', 'core.sparsecheckout', 'core.splitindex', 'core.untrackedcache',
                'extensions.worktreeconfig', 'core.fsmonitor'):
        if any(value.casefold() not in false for value in values.get(key, [])):
            raise MigrationError('special-git-configuration')
    prohibited = ('core.worktree', 'extensions.relativeworktrees', 'extensions.partialclone')
    if any(key in values for key in prohibited):
        raise MigrationError('special-git-configuration')
    if any(key.startswith(('include.', 'includeif.', 'filter.')) or key.endswith('.promisor') for key in values):
        raise MigrationError('special-git-configuration')
    if any(value != '0' for value in values.get('core.repositoryformatversion', ['0'])):
        raise MigrationError('special-git-configuration')
    prefixes = [str(root).replace('\\', '/').casefold().rstrip('/') for root in moving_roots]
    prefixes += ['/mnt/' + value[0].lower() + '/' + value[3:] for value in prefixes if re.match(r'^[a-z]:/', value)]
    for key, entries in values.items():
        for value in entries:
            normalized = value.replace('\\', '/').casefold()
            if any(prefix in normalized for prefix in prefixes):
                raise MigrationError('checkout-specific-configuration')
            if key in ('core.hookspath', 'core.attributesfile', 'core.excludesfile') and '..' in normalized.split('/'):
                raise MigrationError('checkout-specific-configuration')
    # Preserve credentials and arbitrary commands only as a digest, never text.
    return ordinary._digest(text)


def _estate_markers(root):
    """Inspect the complete supported estate, including nested working trees.

    .git administration is inspected separately. No dependency/build subtree is
    silently omitted. A bound or unreadable/reparse candidate blocks coverage.
    """
    started, count, found, queue = time.monotonic(), 0, [], [root]
    while queue:
        directory = queue.pop()
        ordinary._plain_directory(directory)
        with os.scandir(directory) as entries:
            for entry in entries:
                count += 1
                if count > MAX_ENTRIES or time.monotonic() - started > MAX_SECONDS:
                    raise MigrationError('consumer-scan-limit')
                value = entry.stat(follow_symlinks=False)
                item = Path(entry.path)
                if stat.S_ISLNK(value.st_mode) or getattr(value, 'st_file_attributes', 0) & 0x400:
                    raise MigrationError('consumer-evidence-unavailable')
                if entry.name.casefold() == '.git':
                    if not (stat.S_ISREG(value.st_mode) or stat.S_ISDIR(value.st_mode)):
                        raise MigrationError('consumer-evidence-unavailable')
                    found.append(directory)
                elif stat.S_ISDIR(value.st_mode):
                    queue.append(item)
    if len(found) != len(set(found)):
        raise MigrationError('consumer-evidence-unavailable')
    return sorted(found, key=lambda path: str(path).casefold())


def _native_absolute(value):
    return bool(re.match(r'^[A-Za-z]:[\\/]', str(value))) and not any(ord(c) < 32 for c in str(value))


def _consumer_coverage(root, common, members, *, store_aliases=(), affected_roots=()):
    paths = _estate_markers(root)
    expected = {tuple(member['directoryIdentity']) for member in members}
    aliases = [common, *store_aliases]
    stores, records, isolated = {}, [], []
    protected = [*aliases, *(value.parent for value in aliases),
                 *(Path(member['path']) for member in members), *affected_roots]
    evidence = family._Evidence()
    for checkout in paths:
        marker = checkout / '.git'
        is_member = tuple(ordinary._identity(checkout)) in expected
        for member in members:
            parent = Path(member['path'])
            if checkout != parent and family._inside(checkout, parent):
                raise MigrationError('nested-store-requires-review')
        if marker.is_file():
            _record, _raw, admin = family._pointer(evidence, marker)
            if any(family._inside(admin, value) for value in aliases) and not is_member:
                raise MigrationError('unregistered-metadata-consumer')
            absent = ordinary._isolated_missing_admin(_raw[8:], checkout, protected)
            if absent is not None:
                record = {'checkout': str(checkout), 'administrationPath': str(absent),
                          'reason': 'missing-unrelated-administration'}
                isolated.append(record)
                records.append([str(checkout), ordinary._identity(checkout), ordinary._identity(marker),
                                str(absent), record['reason']])
                continue
            if is_member:
                member = next(member for member in members if tuple(member['directoryIdentity']) == tuple(ordinary._identity(checkout)))
                if not member['administrativeId'] or not any(
                        ordinary._same(admin, value / 'worktrees' / member['administrativeId']) for value in aliases):
                    raise MigrationError('pointer-bytes-changed')
                admin = common / 'worktrees' / member['administrativeId']
            ordinary._plain_directory(admin)
        else:
            admin = ordinary._plain_directory(marker)
        _record, raw = evidence.text(admin / 'commondir', optional=True)
        store = family._reference(raw, admin) if raw is not None else admin
        ordinary._plain_directory(store)
        if any(family._inside(store, value) for value in aliases) and not is_member:
            raise MigrationError('unregistered-metadata-consumer')
        stores[str(store)] = store
        if not is_member:
            records.append([str(checkout), ordinary._identity(checkout), ordinary._identity(marker), str(admin), str(store)])
    # A foreign administration directory can consume the moving common store
    # even when its checkout marker lies outside the declared estate.
    for store in stores.values():
        admins = store / 'worktrees'
        if not admins.exists():
            continue
        for name in family._admin_names(admins):
            admin = admins / name
            _record, raw = evidence.text(admin / 'commondir', optional=True)
            target = family._reference(raw, admin) if raw is not None else store
            if any(family._inside(target, value) for value in aliases) and not ordinary._same(store, common):
                raise MigrationError('unregistered-metadata-consumer')
    evidence.verify()
    return {'domain': str(root), 'nestedArchiveAndStaging': 'complete-at-observation',
            'foreignMarkerDigest': ordinary._digest(records), 'markers': len(paths),
            'isolatedDanglingConsumers': isolated,
            'foreignAdministration': 'partial-with-isolated-dangling-admins' if isolated else 'complete-at-observation',
            'outsideUnregisteredConsumers': 'outside-supported-estate-unverified',
            'bounds': {'entries': MAX_ENTRIES, 'seconds': MAX_SECONDS}}


def _raw_metadata(common, members):
    excluded = {'worktrees/' + member['administrativeId'] + '/' + name
                for member in members if member['administrativeId'] is not None
                for name in ('gitdir', 'commondir')}
    tree = _tree(common, excluded=excluded)
    hashes, total, started = {}, 0, time.monotonic()
    # All pointer/config originals are backed up separately. Config and indexes
    # remain invariants; only known reciprocal pointers may change in repair.
    for directory, subdirs, files in os.walk(common):
        relative = Path(directory).relative_to(common)
        if relative.parts and relative.parts[0].casefold() == 'objects':
            subdirs[:] = []
            continue
        for name in files:
            item = Path(directory) / name
            key = item.relative_to(common).as_posix()
            if key in excluded:
                continue
            record, _raw = _file(item)
            total += record['bytes']
            if total > MAX_FILE_BYTES * 4 or time.monotonic() - started > MAX_SECONDS:
                raise MigrationError('metadata-limit')
            hashes[key] = record['sha256']
            if len(hashes) > MAX_ENTRIES:
                raise MigrationError('metadata-limit')
    return {'tree': tree, 'hashes': hashes}


def _shape(members):
    physical = [member for member in members if member['administrativeId'] is None]
    mains = [member for member in members if member['branch'] == 'refs/heads/main']
    if len(physical) != 1 or members[0] is not physical[0] or len(mains) != 1:
        raise MigrationError('unsupported-original-anchor')
    if physical[0]['branch'] is None:
        raise MigrationError('unsupported-original-anchor')
    return 'anchor-main' if physical[0] is mains[0] else 'linked-main'


def _destination(source, member, shape):
    if member['administrativeId'] is None and shape == 'anchor-main':
        return source + '/main', 'logical-default-main'
    return family._proposal(source, member)


def _snapshot(root, state, source, *, profile=None, activity_probe=None, runner=None):
    import workspace_writer
    _unsafe_environment()
    report = family.inspect_family(root, state, source, profile=profile,
                                   activity_probe=activity_probe, git=runner)
    if not report['inspectionComplete']:
        reason = next((row['code'] for row in report['blockers'] if row['kind'] == 'evidence'), 'family-evidence-unavailable')
        raise MigrationError(reason)
    fact = report['evidence']
    shape = _shape(fact['members'])
    for row in report['blockers']:
        if row['kind'] == 'evidence':
            if shape == 'anchor-main' and row['code'] == 'default-at-original-anchor-layout-unsupported':
                # The collector still labels this separately unsupported. This
                # transaction has a positively validated original-main shape.
                continue
            raise MigrationError(row['code'])
    root = ordinary._plain_directory(Path(fact['root']))
    common = ordinary._plain_directory(Path(fact['commonStore']))
    members = fact['members']
    if not 2 <= len(members) <= MAX_MEMBERS:
        raise MigrationError('unsupported-family-size')
    mappings = []
    for member in members:
        path, admin = Path(member['path']), Path(member['adminPath'])
        if path.parent != root or member['relativePath'].startswith(('_archive', '.')):
            raise MigrationError('unsupported-family-member')
        if not ordinary.NAME.fullmatch(path.name):
            raise MigrationError('unsupported-family-member')
        if family._operations(admin):
            raise MigrationError('git-operation')
        for name in ('config.worktree', 'info/sparse-checkout'):
            if os.path.lexists(admin / name):
                raise MigrationError('special-git-configuration')
        if os.path.lexists(path / '.gitmodules'):
            raise MigrationError('submodules-require-review')
        flags = _git(path, 'ls-files', '-v', '-z', runner=runner)
        if any(row and (row[0] == 'S' or row[0].islower()) for row in flags.split('\0')):
            raise MigrationError('special-index-flags')
        member['effectiveConfigDigest'] = _effective_config(path, runner=runner,
                                                           moving_roots=[item['path'] for item in members])
        member['nativeIdentity'] = workspace_writer.store_identity(path)
        member['nativeAdminIdentity'] = workspace_writer.store_identity(admin)
        member['workingInventory'] = _tree(path, skip_git=True)
        member['statusDigest'] = ordinary._digest(_git(path, 'status', '--porcelain=v2', '-z',
                                                     '--untracked-files=all', '--ignore-submodules=none', runner=runner))
        member['index'], _raw = _file(admin / 'index')
        member['fileProperties'] = {}
        names = ('config', 'config.worktree', 'gitdir', 'commondir') if member['administrativeId'] is not None else ('config', 'config.worktree')
        for name in names:
            member['fileProperties'][name], _raw = _file(admin / name, optional=True)
        if member['administrativeId'] is not None:
            member['fileProperties']['marker'], _raw = _file(path / '.git')
            for name in ('marker', 'gitdir', 'commondir'):
                attributes = member['fileProperties'][name]['attributes']
                if attributes & 1 or attributes & ~0x31A7:
                    raise MigrationError('metadata-attributes-require-review')
        destination, role = _destination(source, member, shape)
        mappings.append({'source': member['path'], 'destination': destination, 'role': role,
                         'administrativeId': member['administrativeId']})
    for name in ('modules', 'shallow', 'objects/info/alternates'):
        if os.path.lexists(common / name):
            raise MigrationError('special-object-store')
    fact['estateCoverage'] = _consumer_coverage(root, common, members)
    fact['preservedMetadata'] = _raw_metadata(common, members)
    return {'repository': fact['repository'], 'root': str(root), 'state': str(Path(state)),
            'source': source, 'rootIdentity': workspace_writer.store_identity(root),
            'storeIdentity': workspace_writer.store_identity(common),
            'members': members, 'refsDigest': fact['refsDigest'], 'estateCoverage': fact['estateCoverage'],
            'preservedMetadata': fact['preservedMetadata'], 'shape': shape,
            'proposal': {'logicalDefault': source + '/main',
                         'protectedAnchor': source + '/archive/permanent-anchor' if shape == 'linked-main' else None,
                         'members': mappings}}


def _fixture_guard(root, *overrides):
    if not any(value is not None for value in overrides):
        return
    root = ordinary._plain_directory(root)
    temporary = ordinary._plain_directory(Path(tempfile.gettempdir()))
    if (temporary not in root.parents
            or not any(parent.name.startswith(('family-real-git-', 'family-migration-fixture-', 'family-metadata-'))
                       for parent in root.parents if temporary in parent.parents)):
        raise MigrationError('fixture-overrides-outside-temporary-root')


def _native_engine(path, *, runner=None):
    version = _git(path, '--version', runner=runner).strip()
    match = re.fullmatch(r'git version (\d+)\.(\d+)(?:\.\d+)*\.windows\.\d+', version)
    if os.name != 'nt' or match is None or tuple(map(int, match.groups())) < (2, 50):
        raise MigrationError('native-windows-git-required')
    executable = ordinary._raw_absolute(repositories.GIT_EXECUTABLE)
    if not executable.is_absolute() or executable.name.casefold() != 'git.exe':
        raise MigrationError('native-git-provenance-unavailable')
    record, _raw = _file(executable)
    return {'platform': sys.platform, 'version': version, 'executable': str(executable), 'file': record,
            'pointerNamespace': 'native-windows-absolute'}


def _runtime_module(override=None):
    if override is not None:
        return override
    try:
        import workspace_migration_runtime
        return workspace_migration_runtime
    except ImportError:
        raise MigrationError('runtime-coordination-unavailable') from None


def _safe_reason(error, fallback='migration-unavailable'):
    reason = error.get('reason') if isinstance(error, dict) else getattr(error, 'reason', None)
    return reason if isinstance(reason, str) and re.fullmatch(r'[a-z][a-z0-9-]{0,100}', reason) else fallback


def _runtime_probe(runtime, root, state, request):
    try:
        result = runtime.probe(root, state, request)
        if not isinstance(result, dict) or result.get('allow') is not True:
            raise MigrationError(_safe_reason(result, 'runtime-coordination-unavailable'))
        if len(json.dumps(result, sort_keys=True)) > MAX_JOURNAL_BYTES:
            raise MigrationError('runtime-evidence-limit')
        return result
    except MigrationError:
        raise
    except Exception as error:
        raise MigrationError(_safe_reason(error, 'runtime-coordination-unavailable')) from None


def _layout(root, state):
    try:
        return workspace_layout.load_layout_document(root, state)
    except Exception as error:
        raise MigrationError(_safe_reason(error, 'invalid-layout-state')) from None


def _family_record(snapshot):
    members = []
    aliases = {}
    for original, proposed in zip(snapshot['members'], snapshot['proposal']['members']):
        if original['path'] != proposed['source']:
            raise MigrationError('invalid-family-proposal')
        record = {'path': proposed['destination'], 'role': proposed['role'],
                  'originalPath': original['relativePath'], 'administrativeId': original['administrativeId']}
        members.append(record)
        if record['role'] != 'protected-original-anchor':
            aliases[record['path']] = record['originalPath']
    return {'repository': snapshot['repository'], 'storeIdentity': snapshot['storeIdentity'],
            'commonPath': snapshot['proposal']['members'][0]['destination'] + '/.git', 'members': members}, aliases


def _request(snapshot, phase, **extra):
    source = Path(snapshot['root']) / snapshot['source']
    return {'phase': phase, 'repository': snapshot['repository'], 'source': snapshot['source'],
            'commonStoreIdentity': snapshot['storeIdentity'],
            'currentCommonPath': str(Path(snapshot['members'][0]['path']) / '.git'),
            'oldRoots': [member['path'] for member in snapshot['members']],
            'newRoots': [str(Path(snapshot['root']) / member['destination']) for member in snapshot['proposal']['members']],
            'container': str(source),
            'bookmarkPolicy': 'reopen-or-retarget-after-placement-not-evidence-of-idle',
            'consumerDomain': snapshot['estateCoverage'], **extra}


def _activity(snapshot, paths, profile, state, activity_probe):
    for path in sorted({str(value) for value in paths}):
        value = ordinary._activity(Path(path), profile, state, activity_probe)
        if not value['allow']:
            raise MigrationError(value['reason'])


def create_plan(root, state, source, *, profile=None, activity_probe=None, runtime=None, runner=None):
    """Read-only positive-gate plan for the supported native estate domain."""
    result = {'schemaVersion': SCHEMA, 'kind': PLAN_KIND, 'recordedAt': ordinary._stamp(),
              'ready': False, 'reasons': [], 'snapshot': None}
    try:
        root, state, anchor = ordinary._validate_context(root, state, source)
        _fixture_guard(root, activity_probe, runtime, runner)
        layout = _layout(root, state)
        engine = _native_engine(anchor, runner=runner)
        snapshot = _snapshot(root, state, source, profile=profile, activity_probe=activity_probe, runner=runner)
        # The stronger scanner/config/identity facts are independently collected.
        # The read-only report's unverified policy labels are not apply authority.
        for member in snapshot['members']:
            pointer = member.get('pointerEvidence')
            if pointer and (not _native_absolute(pointer['markerRaw'][8:])
                            or not _native_absolute(pointer['adminGitdirRaw'])):
                raise MigrationError('native-absolute-pointers-required')
        result.update(root=str(root), state=str(state), source=source, repository=snapshot['repository'],
                      snapshot=snapshot, engine=engine, layoutDigest=ordinary._digest(layout), layoutBefore=layout)
        result['runtime'] = _runtime_probe(_runtime_module(runtime), root, state, _request(snapshot, 'plan'))
        _activity(snapshot, [member['path'] for member in snapshot['members']], profile, state, activity_probe)
        result['ready'] = True
    except Exception as error:
        result['reasons'].append(_safe_reason(error, 'family-evidence-unavailable'))
    result['digest'] = ordinary._digest(result)
    return result


def _validate_plan(plan, *, expired=False):
    if (not isinstance(plan, dict) or type(plan.get('schemaVersion')) is not int or plan['schemaVersion'] != SCHEMA
            or plan.get('kind') != PLAN_KIND or plan.get('ready') is not True):
        raise MigrationError('invalid-family-plan')
    value = dict(plan)
    digest = value.pop('digest', None)
    if digest != ordinary._digest(value):
        raise MigrationError('invalid-family-plan')
    try:
        age = (datetime.now(timezone.utc) - datetime.fromisoformat(plan['recordedAt'])).total_seconds()
        if age < 0 or not expired and age > MAX_PLAN_AGE:
            raise MigrationError('stale-plan')
        root, state, source = Path(plan['root']), Path(plan['state']), plan['source']
        snapshot = plan['snapshot']
        if (not root.is_absolute() or not state.is_absolute() or not ordinary.NAME.fullmatch(source) or source.startswith('.')
                or snapshot['root'] != str(root) or snapshot['state'] != str(state)
                or snapshot['source'] != source or snapshot['repository'] != plan['repository']
                or not 2 <= len(snapshot['members']) <= MAX_MEMBERS):
            raise MigrationError('invalid-family-plan')
        workspace_layout.validate_layout_document(root, plan['layoutBefore'])
        if ordinary._digest(plan['layoutBefore']) != plan['layoutDigest']:
            raise MigrationError('invalid-family-plan')
        import workspace_writer
        workspace_writer.validate_store_identity(snapshot['storeIdentity'])
        workspace_writer.validate_store_identity(snapshot['rootIdentity'])
        seen = set()
        for member in snapshot['members']:
            path = Path(member['path'])
            if (path.parent != root or not ordinary.NAME.fullmatch(path.name) or path.name.startswith('.')
                    or member['relativePath'] != path.name or not ordinary.SHA.fullmatch(str(member['head']))):
                raise MigrationError('invalid-family-plan')
            workspace_writer.validate_store_identity(member['nativeIdentity'])
            if path.name.casefold() in seen:
                raise MigrationError('invalid-family-plan')
            seen.add(path.name.casefold())
        if _shape(snapshot['members']) != snapshot['shape']:
            raise MigrationError('invalid-family-plan')
        if snapshot['members'][0]['relativePath'] != source:
            raise MigrationError('invalid-family-plan')
        if len(snapshot['proposal']['members']) != len(snapshot['members']):
            raise MigrationError('invalid-family-plan')
        for member, proposed in zip(snapshot['members'], snapshot['proposal']['members']):
            destination, role = _destination(source, member, snapshot['shape'])
            if (proposed['source'] != member['path'] or proposed['destination'] != destination
                    or proposed['role'] != role or proposed['administrativeId'] != member['administrativeId']):
                raise MigrationError('invalid-family-plan')
        _family_record(snapshot)
    except (KeyError, TypeError, ValueError, OverflowError):
        raise MigrationError('invalid-family-plan') from None


def _locations(root, journal):
    """Find each original directory exactly once; never infer from a name."""
    import workspace_writer
    snapshot = journal['plan']['snapshot']
    source = root / snapshot['source']
    source_is_original = (source.exists() and workspace_writer.store_identity(ordinary._plain_directory(source))
                          == snapshot['members'][0]['nativeIdentity'])
    found = []
    for index, member in enumerate(snapshot['members']):
        old = Path(member['path'])
        staged = root / journal['staging'][index]
        final = root / snapshot['proposal']['members'][index]['destination']
        candidates = (old, staged) if source_is_original else (old, staged, final)
        matches = []
        for candidate in dict.fromkeys(candidates):
            if os.path.lexists(candidate):
                ordinary._plain_directory(candidate)
                identity = workspace_writer.store_identity(candidate)
                if identity == member['nativeIdentity']:
                    matches.append(candidate)
                elif candidate != source or identity != journal.get('containerIdentity'):
                    raise MigrationError('foreign-member-location')
        if len(matches) != 1:
            raise MigrationError('recovery-member-ambiguous')
        found.append(matches[0])
    return found


def _operation(journal_path, journal, operation, action, checkpoint=None, gate=None):
    """Intent is durable before action; recovery also tolerates the finish gap."""
    journal['intent'] = operation
    if operation['kind'] == 'repair':
        journal['repairMayHaveRun'] = True
    journal['updatedAt'] = ordinary._stamp()
    _save(journal_path, journal)
    name = operation['id']
    if checkpoint:
        checkpoint('before:' + name)
    if gate:
        gate()
    if journal.get('active'):
        _hold(Path(journal['plan']['root']), Path(journal['plan']['state']), journal_path, journal, name)
    action()
    if checkpoint:
        checkpoint('after:' + name)
    journal.setdefault('completed', []).append(operation)
    journal['intent'] = None
    journal['updatedAt'] = ordinary._stamp()
    _save(journal_path, journal)


def _save(path, journal):
    if len(json.dumps(journal, sort_keys=True)) > MAX_JOURNAL_BYTES:
        raise MigrationError('journal-limit')
    ordinary._atomic_json(path, journal)


def _common_candidates(root, journal):
    snapshot = journal['plan']['snapshot']
    return [Path(snapshot['members'][0]['path']) / '.git',
            root / journal['staging'][0] / '.git',
            root / snapshot['proposal']['members'][0]['destination'] / '.git']


def _verify_pointers(root, journal, paths):
    snapshot = journal['plan']['snapshot']
    common = paths[0] / '.git'
    stores = _common_candidates(root, journal)
    for index, member in enumerate(snapshot['members'][1:], 1):
        marker = paths[index] / '.git'
        admin = common / 'worktrees' / member['administrativeId']
        record, raw = _file(marker)
        original = member['fileProperties']['marker']
        if record['sha256'] == original['sha256'] and any(record[key] != original[key] for key in ('mode', 'attributes')):
            raise MigrationError('pointer-attributes-changed')
        try:
            text = raw.decode('utf-8').strip()
        except UnicodeError:
            raise MigrationError('pointer-bytes-changed') from None
        if not text.startswith('gitdir: ') or not _native_absolute(text[8:]):
            raise MigrationError('pointer-bytes-changed')
        target = family._reference(text[8:], marker.parent)
        if not any(ordinary._same(target, store / 'worktrees' / member['administrativeId']) for store in stores):
            raise MigrationError('pointer-bytes-changed')
        record, raw = _file(admin / 'gitdir')
        original = member['fileProperties']['gitdir']
        if record['sha256'] == original['sha256'] and any(record[key] != original[key] for key in ('mode', 'attributes')):
            raise MigrationError('pointer-attributes-changed')
        try:
            text = raw.decode('utf-8').strip()
        except UnicodeError:
            raise MigrationError('pointer-bytes-changed') from None
        candidates = [Path(member['path']) / '.git', root / journal['staging'][index] / '.git',
                      root / snapshot['proposal']['members'][index]['destination'] / '.git']
        if not _native_absolute(text):
            raise MigrationError('pointer-bytes-changed')
        # gitdir points to a file; validate its parent without resolving away a
        # raw reparse component or treating the .git file as a directory.
        actual = family._reference(text, admin, file=True)
        if not any(ordinary._same(actual, value) for value in candidates):
            raise MigrationError('pointer-bytes-changed')
        record, raw = _file(admin / 'commondir')
        original = member['fileProperties']['commondir']
        if any(record[key] != original[key] for key in ('mode', 'attributes')):
            raise MigrationError('pointer-attributes-changed')
        if raw.decode('utf-8').strip() != member['pointerEvidence']['commondirRaw']:
            raise MigrationError('pointer-bytes-changed')


def _verify_material(root, journal, paths):
    import workspace_writer
    snapshot = journal['plan']['snapshot']
    if workspace_writer.store_identity(root) != snapshot['rootIdentity']:
        raise MigrationError('root-identity-changed')
    common = paths[0] / '.git'
    ordinary._plain_directory(common)
    if workspace_writer.store_identity(common) != snapshot['storeIdentity']:
        raise MigrationError('store-identity-changed')
    if _raw_metadata(common, snapshot['members']) != snapshot['preservedMetadata']:
        raise MigrationError('git-metadata-changed')
    for index, (member, path) in enumerate(zip(snapshot['members'], paths)):
        ordinary._plain_directory(path)
        admin = common if index == 0 else common / 'worktrees' / member['administrativeId']
        if (workspace_writer.store_identity(path) != member['nativeIdentity']
                or workspace_writer.store_identity(admin) != member['nativeAdminIdentity']):
            raise MigrationError('member-identity-changed')
        if _tree(path, skip_git=True) != member['workingInventory']:
            raise MigrationError('contents-changed')
        if family._operations(admin):
            raise MigrationError('git-operation')
        current, _raw = _file(admin / 'index')
        if current != member['index']:
            raise MigrationError('index-changed')
    _verify_pointers(root, journal, paths)
    current = [{**member, 'path': str(path)} for member, path in zip(snapshot['members'], paths)]
    affected = [*(Path(member['path']) for member in snapshot['members']),
                *(root / name for name in journal['staging']),
                *(root / member['destination'] for member in snapshot['proposal']['members']), root / snapshot['source']]
    coverage = _consumer_coverage(root, common, current, store_aliases=_common_candidates(root, journal), affected_roots=affected)
    if coverage['foreignMarkerDigest'] != snapshot['estateCoverage']['foreignMarkerDigest']:
        raise MigrationError('estate-consumers-changed')


def _verify_git(journal, paths, *, runner=None):
    snapshot = journal['plan']['snapshot']
    common = paths[0] / '.git'
    registrations = family._listing(_git(paths[0], 'worktree', 'list', '--porcelain', '-z', runner=runner))
    observed = {str(ordinary._plain_directory(family._reference(row['worktree'], paths[0]))): row for row in registrations}
    if set(observed) != set(map(str, paths)):
        raise MigrationError('registration-membership-changed')
    if family._admin_names(common / 'worktrees') != sorted((member['administrativeId'] for member in snapshot['members'][1:]), key=str.casefold):
        raise MigrationError('administrative-id-changed')
    for member, path in zip(snapshot['members'], paths):
        row = observed[str(path)]
        if row.get('branch') != member['branch'] or row['HEAD'] != member['head']:
            raise MigrationError('head-changed')
        identity = _git(path, 'rev-parse', '--show-toplevel', '--path-format=absolute',
                        '--git-common-dir', '--absolute-git-dir', runner=runner).splitlines()
        admin = common if member['administrativeId'] is None else common / 'worktrees' / member['administrativeId']
        if (len(identity) != 3 or not ordinary._same(identity[0], path)
                or not ordinary._same(identity[1], common) or not ordinary._same(identity[2], admin)):
            raise MigrationError('git-links-changed')
        if ordinary._digest(_git(path, 'status', '--porcelain=v2', '-z', '--untracked-files=all',
                                 '--ignore-submodules=none', runner=runner)) != member['statusDigest']:
            raise MigrationError('git-status-changed')
        if _effective_config(path, runner=runner, moving_roots=[item['path'] for item in snapshot['members']]) != member['effectiveConfigDigest']:
            raise MigrationError('git-configuration-changed')
    if ordinary._digest(_git(paths[0], 'for-each-ref', '--format=%(refname)%00%(objectname)%00%(symref)', runner=runner)) != snapshot['refsDigest']:
        raise MigrationError('refs-changed')


def _backup_entries(snapshot):
    entries = []
    for index, member in enumerate(snapshot['members']):
        if index:
            entries.append({'member': index, 'area': 'checkout', 'relative': '.git'})
            for name in ('gitdir', 'commondir'):
                entries.append({'member': index, 'area': 'admin', 'relative': name})
        for name in ('config', 'config.worktree'):
            entries.append({'member': index, 'area': 'admin', 'relative': name})
    return entries


def _entry_path(entry, snapshot, paths):
    member = snapshot['members'][entry['member']]
    directory = paths[entry['member']] if entry['area'] == 'checkout' else (
        paths[0] / '.git' if member['administrativeId'] is None
        else paths[0] / '.git' / 'worktrees' / member['administrativeId'])
    return directory / entry['relative']


def _backups(journal_path, journal, paths):
    directory = journal_path.parent / (journal['id'] + '.files')
    directory.mkdir(mode=0o700)
    ordinary._plain_directory(directory)
    entries = _backup_entries(journal['plan']['snapshot'])
    for index, entry in enumerate(entries):
        target = _entry_path(entry, journal['plan']['snapshot'], paths)
        record, raw = _file(target, optional=True)
        entry['original'] = record
        if raw is not None:
            name = str(index) + '.bin'
            output = directory / name
            descriptor = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, 'wb') as stream:
                stream.write(raw)
                stream.flush()
                os.fsync(stream.fileno())
            entry['backup'] = name
    journal['backups'] = entries
    journal['backupDirectoryIdentity'] = ordinary._identity(directory)
    _validate_backups(journal)
    _save(journal_path, journal)


def _validate_backups(journal):
    snapshot = journal['plan']['snapshot']
    entries = journal.get('backups')
    expected = _backup_entries(snapshot)
    if not isinstance(entries, list) or len(entries) != len(expected):
        raise MigrationError('invalid-metadata-backups')
    for index, (entry, required) in enumerate(zip(entries, expected)):
        if (not isinstance(entry, dict) or type(entry.get('member')) is not int
                or any(entry.get(key) != value for key, value in required.items())
                or set(entry) - {'member', 'area', 'relative', 'original', 'backup'}):
            raise MigrationError('invalid-metadata-backups')
        member = snapshot['members'][entry['member']]
        if entry['area'] == 'checkout':
            original = member['fileProperties']['marker']
        else:
            original = member['fileProperties'][entry['relative']]
        record = entry.get('original')
        if (not isinstance(record, dict) or any(record.get(key) != original.get(key)
                                               for key in ('exists', 'identity', 'bytes', 'sha256', 'mode', 'attributes'))):
            raise MigrationError('invalid-metadata-backups')
        if (record['exists'] and entry.get('backup') != str(index) + '.bin'
                or not record['exists'] and 'backup' in entry):
            raise MigrationError('invalid-metadata-backups')


def _restore_pointers(journal_path, journal, paths, checkpoint=None, gate=None):
    snapshot = journal['plan']['snapshot']
    directory = journal_path.parent / (journal['id'] + '.files')
    if ordinary._identity(ordinary._plain_directory(directory)) != journal['backupDirectoryIdentity']:
        raise MigrationError('backup-identity-changed')
    for index, entry in enumerate(journal['backups']):
        target = _entry_path(entry, snapshot, paths)
        current, current_raw = _file(target, optional=True)
        original = entry['original']
        if not original['exists']:
            if current['exists']:
                raise MigrationError('metadata-changed')
            continue
        backup_record, raw = _file(directory / entry['backup'])
        if backup_record['sha256'] != original['sha256']:
            raise MigrationError('backup-bytes-changed')
        if current_raw == raw:
            if any(current[key] != original[key] for key in ('mode', 'attributes')):
                raise MigrationError('pointer-attributes-changed')
            continue
        if entry['relative'] in ('config', 'config.worktree'):
            raise MigrationError('git-configuration-changed')
        # All current pointer bytes were validated against this transaction's
        # exact admin IDs and old/staging/final paths before restoration.
        temporary = directory / ('restore-' + str(index) + '-' + uuid.uuid4().hex + '.bin')
        def restore(target=target, temporary=temporary, expected=current, raw=raw):
            record, _bytes = _file(target)
            if record != expected:
                raise MigrationError('pointer-bytes-changed')
            descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, 'wb') as stream:
                stream.write(raw)
                stream.flush()
                os.fsync(stream.fileno())
            os.chmod(temporary, original['mode'])
            if os.name == 'nt':
                import ctypes
                if not ctypes.windll.kernel32.SetFileAttributesW(str(temporary), original['attributes']):
                    raise MigrationError('metadata-attributes-unavailable')
            os.replace(temporary, target)
        _operation(journal_path, journal, {'id': 'restore-pointer-' + str(index), 'kind': 'metadata-restore',
                                           'member': entry['member'], 'relative': entry['relative'],
                                           'temporary': temporary.name}, restore, checkpoint, gate)


def _repair(paths, *, runner=None):
    flags = ['--no-relative-paths'] if os.name == 'nt' else []
    _git(paths[0], '-c', 'worktree.useRelativePaths=false', 'worktree', 'repair', *flags,
         *map(str, paths[1:]), runner=runner)


def _hold(root, state, journal_path, journal, phase):
    layout = _layout(root, state)
    repository = journal['plan']['repository']
    record = layout['maintenance'].get(repository)
    if record is not None and (record.get('owner') != journal['owner']
                               or not ordinary._same(record.get('journal', ''), journal_path)):
        raise MigrationError('maintenance-owner-mismatch')
    if phase is None:
        layout['maintenance'].pop(repository, None)
    else:
        layout['maintenance'][repository] = {'owner': journal['owner'], 'phase': phase,
                                             'journal': str(journal_path), 'startedAt': journal['startedAt']}
    ordinary._atomic_json(state / ordinary.LAYOUT_FILE, layout)


def _move(root, source, destination, identity):
    import workspace_writer
    ordinary._plain_directory(source)
    if workspace_writer.store_identity(source) != identity:
        raise MigrationError('member-identity-changed')
    ordinary._move(root, source, destination, ordinary._identity(source), ordinary._rename_noreplace)


def _caller(paths):
    current = Path.cwd().resolve()
    if any(family._inside(current, path) for path in paths):
        raise MigrationError('caller-inside-family')


def _container(root, journal):
    import workspace_writer
    source = root / journal['plan']['source']
    if not source.exists():
        return
    identity = workspace_writer.store_identity(ordinary._plain_directory(source))
    if identity == journal['plan']['snapshot']['members'][0]['nativeIdentity']:
        return
    if identity != journal.get('containerIdentity'):
        raise MigrationError('foreign-container-identity')
    expected = {member['destination'] for member in journal['plan']['snapshot']['proposal']['members']}
    allowed = {root / value for value in expected}
    for target in tuple(allowed):
        allowed.update(parent for parent in target.parents if source in parent.parents)
    queue = [source]
    while queue:
        directory = queue.pop()
        for item in directory.iterdir():
            ordinary._plain_directory(item)
            if item not in allowed:
                raise MigrationError('foreign-container-content')
            if item not in {root / value for value in expected}:
                queue.append(item)


def _gate(root, state, journal, runtime, dispatch, lease, profile, activity_probe, *, phase):
    import workspace_writer
    _unsafe_environment()
    snapshot = journal['plan']['snapshot']
    workspace_writer.require_lease(lease, state, snapshot['storeIdentity'])
    paths = _locations(root, journal)
    _caller(paths)
    _container(root, journal)
    scopes = [Path(member['path']) for member in snapshot['members']]
    scopes.extend(paths)
    scopes.append(root / snapshot['source'])
    _activity(snapshot, scopes, profile, state, activity_probe)
    journal['runtimeEvidence'] = _runtime_probe(runtime, root, state, _request(
        snapshot, phase, dispatchGuard=dispatch, storeLease=lease,
        currentCommonPath=str(paths[0] / '.git'), currentRoots=list(map(str, paths)),
        stagingRoots=[str(root / name) for name in journal['staging']],
        priorEvidence=journal.get('runtimeEvidence', journal['plan'].get('runtime'))))
    _verify_material(root, journal, paths)
    _activity(snapshot, scopes, profile, state, activity_probe)
    return paths


def _terminal(root, state, path, journal, phase, checkpoint=None):
    journal.update(phase=phase, intent=None, updatedAt=ordinary._stamp())
    _save(path, journal)
    if checkpoint:
        checkpoint('terminal:' + phase)
    _hold(root, state, path, journal, None)
    if checkpoint:
        checkpoint('maintenance-released')


def _layout_patch(root, state, journal, *, reverse=False):
    if not journal.get('layoutPatch'):
        return
    current = _layout(root, state)
    try:
        value = workspace_layout.apply_family_layout_patch(root, current, journal['layoutPatch'],
                                                          owner=journal['owner'], reverse=reverse)
    except Exception as error:
        raise MigrationError(_safe_reason(error, 'layout-state-changed')) from None
    ordinary._atomic_json(state / ordinary.LAYOUT_FILE, value)


def _rollback(root, state, path, journal, runtime, dispatch, lease, profile, activity_probe,
              runner=None, checkpoint=None):
    snapshot = journal['plan']['snapshot']
    paths = _gate(root, state, journal, runtime, dispatch, lease, profile, activity_probe, phase='recover')
    repair_possible = journal.get('repairMayHaveRun') is True
    guard = lambda: _gate(root, state, journal, runtime, dispatch, lease, profile, activity_probe, phase='recover')
    # Move all originals to their unique stage names first. This also frees the
    # container without overwriting a folder that appeared at an old root.
    for index, (member, current) in enumerate(zip(snapshot['members'], paths)):
        staged = root / journal['staging'][index]
        if current == Path(member['path']) or current == staged:
            continue
        _gate(root, state, journal, runtime, dispatch, lease, profile, activity_probe, phase='recover')
        _operation(path, journal, {'id': 'rollback-stage-' + str(index), 'kind': 'move',
                                  'from': str(current), 'to': str(staged)},
                   lambda current=current, staged=staged, member=member: _move(root, current, staged, member['nativeIdentity']), checkpoint, guard)
    source = root / snapshot['source']
    actual = _locations(root, journal)
    if source.exists() and source != actual[0]:
        import workspace_writer
        if not journal.get('containerIdentity') or workspace_writer.store_identity(source) != journal['containerIdentity']:
            raise MigrationError('rollback-container-changed')
        holding = root / journal['holding']
        _operation(path, journal, {'id': 'rollback-retain-container', 'kind': 'container-move',
                                  'from': str(source), 'to': str(holding)},
                   lambda: _move(root, source, holding, journal['containerIdentity']), checkpoint, guard)
    for index, member in enumerate(snapshot['members']):
        current = _locations(root, journal)[index]
        old = Path(member['path'])
        if current == old:
            continue
        _gate(root, state, journal, runtime, dispatch, lease, profile, activity_probe, phase='recover')
        _operation(path, journal, {'id': 'rollback-place-' + str(index), 'kind': 'move',
                                  'from': str(current), 'to': str(old)},
                   lambda current=current, old=old, member=member: _move(root, current, old, member['nativeIdentity']), checkpoint, guard)
    old_paths = [Path(member['path']) for member in snapshot['members']]
    _gate(root, state, journal, runtime, dispatch, lease, profile, activity_probe, phase='recover')
    if repair_possible:
        _operation(path, journal, {'id': 'rollback-repair', 'kind': 'repair'},
                   lambda: _repair(old_paths, runner=runner), checkpoint, guard)
        _verify_pointers(root, journal, old_paths)
        _restore_pointers(path, journal, old_paths, checkpoint, guard)
    _verify_git(journal, old_paths, runner=runner)
    _verify_material(root, journal, old_paths)
    _operation(path, journal, {'id': 'rollback-layout', 'kind': 'layout'},
               lambda: _layout_patch(root, state, journal, reverse=True), checkpoint, guard)
    _terminal(root, state, path, journal, 'rolled-back', checkpoint)
    return {'state': 'rolled-back', 'journal': str(path), 'repository': snapshot['repository'], 'deleted': False}


def _volume(identity):
    return identity.get('volume') if identity.get('scheme') == 'windows-file-id-v1' else identity.get('device')


def _journal(root, state, plan, owner):
    identifier = uuid.uuid4().hex
    directory = state / 'workspace-family-migrations'
    directory.mkdir(exist_ok=True)
    ordinary._plain_directory(directory)
    value = {'schemaVersion': SCHEMA, 'kind': JOURNAL_KIND, 'id': identifier, 'owner': owner,
             'plan': plan, 'planDigest': plan['digest'], 'phase': 'planned', 'active': False,
             'startedAt': ordinary._stamp(), 'completed': [], 'intent': None,
             'staging': ['.workspace-migration-' + identifier + '-member-' + str(index)
                         for index in range(len(plan['snapshot']['members']))],
             'holding': '.workspace-migration-' + identifier + '-container', 'repairMayHaveRun': False}
    for name in [*value['staging'], value['holding']]:
        if os.path.lexists(root / name):
            raise MigrationError('staging-exists')
    path = directory / (identifier + '.json')
    _save(path, value)
    return path, value


def apply_plan(plan, owner, *, root=None, state=None, profile=None, activity_probe=None,
               runtime=None, runner=None, checkpoint=None):
    """Apply only an exact positive-gate plan, preserving the original store."""
    _validate_plan(plan)
    if not ordinary.OWNER.fullmatch(owner or ''):
        raise MigrationError('invalid-maintenance-owner')
    if ((root is not None and not ordinary._same(root, plan['root']))
            or (state is not None and not ordinary._same(state, plan['state']))):
        raise MigrationError('plan-context-mismatch')
    root, state, source = ordinary._validate_context(plan['root'], plan['state'], plan['source'])
    _fixture_guard(root, activity_probe, runtime, runner, checkpoint)
    snapshot = plan['snapshot']
    _caller([Path(member['path']) for member in snapshot['members']])
    implementation = _runtime_module(runtime)
    import workspace_writer
    journal_path, journal = None, None
    try:
        with ExitStack() as stack:
            stack.enter_context(ordinary._transaction(state))
            dispatch = stack.enter_context(implementation.coordination(root, state, _request(snapshot, 'apply')))
            lease = stack.enter_context(workspace_writer.family_writer_lock(state, snapshot['storeIdentity'], dispatch=dispatch))
            stack.enter_context(repository_sync._lock(state, source / '.git'))
            layout = _layout(root, state)
            if ordinary._digest(layout) != plan['layoutDigest']:
                raise MigrationError('layout-state-changed')
            if _native_engine(source, runner=runner) != plan['engine']:
                raise MigrationError('native-git-changed')
            if _volume(workspace_writer.store_identity(state)) != _volume(snapshot['rootIdentity']):
                raise MigrationError('backup-volume-unsupported')
            actual = _snapshot(root, state, plan['source'], profile=profile, activity_probe=activity_probe, runner=runner)
            if actual != snapshot:
                raise MigrationError('family-plan-changed')
            _runtime_probe(implementation, root, state, _request(snapshot, 'apply', dispatchGuard=dispatch, storeLease=lease))
            _activity(snapshot, [member['path'] for member in snapshot['members']], profile, state, activity_probe)
            journal_path, journal = _journal(root, state, plan, owner)
            try:
                _backups(journal_path, journal, [Path(member['path']) for member in snapshot['members']])
                _operation(journal_path, journal, {'id': 'publish-maintenance', 'kind': 'maintenance'},
                           lambda: _hold(root, state, journal_path, journal, 'maintenance'), checkpoint)
                journal['active'] = True
                journal['phase'] = 'moving'
                family_record, aliases = _family_record(snapshot)
                journal['layoutPatch'] = workspace_layout.prepare_family_layout_patch(
                    root, _layout(root, state), family_record, aliases,
                    store_identity=snapshot['storeIdentity'], owner=owner)
                _save(journal_path, journal)
                guard = lambda: _gate(root, state, journal, implementation, dispatch, lease,
                                      profile, activity_probe, phase='apply')
                guard()
                holding = root / journal['holding']
                def prepare_container():
                    holding.mkdir()
                    journal['containerIdentity'] = workspace_writer.store_identity(holding)
                    _save(journal_path, journal)
                    if snapshot['shape'] == 'linked-main':
                        (holding / 'archive').mkdir()
                    (holding / 'worktrees').mkdir()
                    journal['containerSkeleton'] = _tree(holding)
                    _save(journal_path, journal)
                _operation(journal_path, journal, {'id': 'prepare-container', 'kind': 'container-create'},
                           prepare_container, checkpoint, guard)
                for index, member in enumerate(snapshot['members']):
                    staged = root / journal['staging'][index]
                    old = Path(member['path'])
                    _operation(journal_path, journal, {'id': 'stage-' + str(index), 'kind': 'move',
                                                     'from': str(old), 'to': str(staged)},
                               lambda old=old, staged=staged, member=member: _move(root, old, staged, member['nativeIdentity']),
                               checkpoint, guard)
                if _tree(holding) != journal['containerSkeleton']:
                    raise MigrationError('foreign-container-content')
                _operation(journal_path, journal, {'id': 'install-container', 'kind': 'container-move',
                                                 'from': str(holding), 'to': str(source)},
                           lambda: _move(root, holding, source, journal['containerIdentity']), checkpoint, guard)
                for index, member in enumerate(snapshot['members']):
                    staged = root / journal['staging'][index]
                    destination = root / snapshot['proposal']['members'][index]['destination']
                    _operation(journal_path, journal, {'id': 'place-' + str(index), 'kind': 'move',
                                                     'from': str(staged), 'to': str(destination)},
                               lambda staged=staged, destination=destination, member=member: _move(
                                   root, staged, destination, member['nativeIdentity']), checkpoint, guard)
                placed = [root / member['destination'] for member in snapshot['proposal']['members']]
                _operation(journal_path, journal, {'id': 'repair', 'kind': 'repair'},
                           lambda: _repair(placed, runner=runner), checkpoint, guard)
                _verify_git(journal, placed, runner=runner)
                guard()
                _operation(journal_path, journal, {'id': 'publish-layout', 'kind': 'layout'},
                           lambda: _layout_patch(root, state, journal), checkpoint, guard)
                _terminal(root, state, journal_path, journal, 'complete', checkpoint)
                return {'state': 'complete', 'repository': snapshot['repository'], 'journal': str(journal_path),
                        'destination': plan['source'] + '/main', 'protectedAnchor': snapshot['proposal']['protectedAnchor'],
                        'deleted': False, 'outsideEstateConsumers': 'unverified-outside-supported-domain'}
            except Exception as error:
                reason = _safe_reason(error, 'family-migration-failed')
                journal['reason'] = reason
                if journal['phase'] != 'complete':
                    try:
                        _rollback(root, state, journal_path, journal, implementation, dispatch, lease,
                                  profile, activity_probe, runner)
                    except Exception as recovery_error:
                        journal.update(phase='recovery-required', recoveryReason=_safe_reason(recovery_error, 'recovery-unavailable'))
                        _save(journal_path, journal)
                raise MigrationError(reason, journal=str(journal_path)) from None
    except MigrationError:
        raise
    except Exception as error:
        raise MigrationError(_safe_reason(error), journal=str(journal_path) if journal_path else None) from None


def _load_journal(root, state, journal_file, owner):
    directory = ordinary._plain_directory(state / 'workspace-family-migrations')
    supplied = ordinary._raw_absolute(journal_file)
    parent = ordinary._plain_directory(supplied.parent)
    if parent != directory or not re.fullmatch(r'[0-9a-f]{32}\.json', supplied.name):
        raise MigrationError('invalid-journal-file')
    path = parent / supplied.name
    info = path.lstat()
    if (not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode)
            or getattr(info, 'st_file_attributes', 0) & 0x400 or info.st_size > MAX_JOURNAL_BYTES):
        raise MigrationError('invalid-journal-file')
    try:
        journal = json.loads(path.read_text(encoding='utf-8'))
        if (type(journal.get('schemaVersion')) is not int or journal['schemaVersion'] != SCHEMA
                or journal.get('kind') != JOURNAL_KIND or journal.get('id') != path.stem
                or journal.get('owner') != owner or journal.get('phase') not in
                ('planned', 'moving', 'complete', 'rolled-back', 'recovery-required')
                or not isinstance(journal.get('completed'), list)):
            raise MigrationError('invalid-family-journal')
        plan = journal['plan']
        _validate_plan(plan, expired=True)
        if (journal['planDigest'] != plan['digest'] or not ordinary._same(plan['root'], root)
                or not ordinary._same(plan['state'], state)
                or journal['staging'] != ['.workspace-migration-' + path.stem + '-member-' + str(index)
                                           for index in range(len(plan['snapshot']['members']))]
                or journal['holding'] != '.workspace-migration-' + path.stem + '-container'):
            raise MigrationError('invalid-family-journal')
        if type(journal.get('active')) is not bool or type(journal.get('repairMayHaveRun')) is not bool:
            raise MigrationError('invalid-family-journal')
        if 'containerIdentity' in journal:
            import workspace_writer
            workspace_writer.validate_store_identity(journal['containerIdentity'])
        if 'backups' in journal:
            _validate_backups(journal)
        elif journal['active'] or journal['repairMayHaveRun'] or journal.get('layoutPatch'):
            raise MigrationError('invalid-metadata-backups')
        if journal.get('layoutPatch'):
            record, aliases = _family_record(plan['snapshot'])
            expected_patch = workspace_layout.prepare_family_layout_patch(
                root, plan['layoutBefore'], record, aliases,
                store_identity=plan['snapshot']['storeIdentity'], owner=owner)
            if journal['layoutPatch'] != expected_patch:
                raise MigrationError('invalid-layout-patch')
        if len(journal['completed']) > 4096:
            raise MigrationError('invalid-family-journal')
        for operation in [*journal['completed'], *([journal['intent']] if journal.get('intent') is not None else [])]:
            if (not isinstance(operation, dict) or not re.fullmatch(r'[a-z0-9-]{1,100}', str(operation.get('id', '')))
                    or operation.get('kind') not in ('move', 'repair', 'layout', 'maintenance', 'container-create',
                                                   'container-move', 'metadata-restore')):
                raise MigrationError('invalid-family-journal')
        return path, journal
    except (KeyError, ValueError, TypeError, RecursionError):
        raise MigrationError('invalid-family-journal') from None


def recover_journal(root, state, journal_file, owner, *, profile=None, activity_probe=None,
                    runtime=None, runner=None, checkpoint=None):
    """Restore original placement only when fresh evidence still matches."""
    if not ordinary.OWNER.fullmatch(owner or ''):
        raise MigrationError('invalid-maintenance-owner')
    root = ordinary._plain_directory(ordinary._raw_absolute(root))
    state = ordinary._plain_directory(ordinary._raw_absolute(state))
    _fixture_guard(root, activity_probe, runtime, runner, checkpoint)
    path, journal = _load_journal(root, state, journal_file, owner)
    snapshot = journal['plan']['snapshot']
    _caller(_locations(root, journal))
    implementation = _runtime_module(runtime)
    import workspace_writer
    try:
        with ExitStack() as stack:
            stack.enter_context(ordinary._transaction(state))
            dispatch = stack.enter_context(implementation.coordination(root, state, _request(snapshot, 'recover')))
            lease = stack.enter_context(workspace_writer.family_writer_lock(state, snapshot['storeIdentity'], dispatch=dispatch))
            stack.enter_context(repository_sync._lock(state, Path(snapshot['members'][0]['path']) / '.git'))
            layout = _layout(root, state)
            hold = layout['maintenance'].get(snapshot['repository'])
            if hold is not None and (hold.get('owner') != owner or not ordinary._same(hold.get('journal', ''), path)):
                raise MigrationError('maintenance-owner-mismatch')
            if hold is None and journal['phase'] not in ('planned', *TERMINAL):
                raise MigrationError('maintenance-owner-mismatch')
            paths = _gate(root, state, journal, implementation, dispatch, lease, profile, activity_probe, phase='recover')
            if _native_engine(paths[0], runner=runner) != journal['plan']['engine']:
                raise MigrationError('native-git-changed')
            if journal['phase'] in TERMINAL:
                expected = ([root / member['destination'] for member in snapshot['proposal']['members']]
                            if journal['phase'] == 'complete' else [Path(member['path']) for member in snapshot['members']])
                if paths != expected:
                    raise MigrationError('terminal-placement-changed')
                _verify_git(journal, paths, runner=runner)
                if hold is not None:
                    _terminal(root, state, path, journal, journal['phase'], checkpoint)
                return {'state': journal['phase'], 'repository': snapshot['repository'], 'journal': str(path), 'deleted': False}
            return _rollback(root, state, path, journal, implementation, dispatch, lease,
                             profile, activity_probe, runner, checkpoint)
    except MigrationError:
        raise
    except Exception as error:
        raise MigrationError(_safe_reason(error, 'recovery-unavailable'), journal=str(path)) from None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True, type=Path)
    parser.add_argument('--state', required=True, type=Path)
    operations = parser.add_subparsers(dest='operation', required=True)
    planning = operations.add_parser('plan')
    planning.add_argument('source')
    applying = operations.add_parser('apply')
    applying.add_argument('--plan', required=True, type=Path)
    applying.add_argument('--owner', required=True)
    recovery = operations.add_parser('recover')
    recovery.add_argument('--journal', required=True, type=Path)
    recovery.add_argument('--owner', required=True)
    args = parser.parse_args(argv)
    try:
        if args.operation == 'plan':
            value = create_plan(args.root, args.state, args.source)
        elif args.operation == 'apply':
            _record, raw = _file(args.plan)
            if len(raw) > MAX_JOURNAL_BYTES:
                raise MigrationError('plan-limit')
            value = apply_plan(json.loads(raw), args.owner, root=args.root, state=args.state)
        else:
            value = recover_journal(args.root, args.state, args.journal, args.owner)
        print(json.dumps(value, sort_keys=True))
        return 0 if value.get('ready', True) else 2
    except Exception as error:
        print(json.dumps({'state': 'blocked', 'reason': _safe_reason(error), 'journal': getattr(error, 'journal', None)}))
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
