"""Read-only evidence for a future original-anchor and linked-worktree move.

No function in this module moves material, repairs Git metadata, publishes
maintenance or authorizes apply. The factual manifest can be compared by a
future transaction controller; its policy gates remain explicit and closed.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

import repositories
import workspace_activity
import workspace_layout
import workspace_migration as migration


SCHEMA = 1
MAX_MEMBERS = 256
MAX_FILE_BYTES = 16 * 1024 * 1024
MAX_METADATA_BYTES = 64 * 1024 * 1024
MAX_POINTER_BYTES = 4096
OPERATIONS = ('index.lock', 'HEAD.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD',
              'REVERT_HEAD', 'REBASE_HEAD', 'AUTO_MERGE', 'BISECT_LOG',
              'rebase-merge', 'rebase-apply', 'sequencer', 'locked',
              'packed-refs.lock', 'config.lock', 'shallow.lock')


def _normal(path):
    return os.path.normcase(str(path)).casefold()


def _inside(path, parent):
    return path == parent or parent in path.parents


def _dialect(value):
    value = str(value).replace('\\', '/')
    return 'wsl' if re.match(r'^/mnt/[A-Za-z]/', value) else 'windows' if re.match(r'^[A-Za-z]:/', value) else 'posix-or-relative'


class _Evidence:
    def __init__(self):
        self.bytes = 0
        self.files = {}

    def remember(self, path, value):
        previous = self.files.get(str(path))
        if previous is not None and previous != value:
            raise migration.MigrationError('metadata-changed')
        self.files[str(path)] = dict(value)

    def file(self, path, *, optional=False, limit=MAX_FILE_BYTES):
        """Read only Git administration, recording stable identity and bytes."""
        path = Path(path)
        migration._directory_path(path.parent)
        try:
            before = path.lstat()
        except FileNotFoundError:
            if optional:
                value = {'exists': False}
                self.remember(path, value)
                return value, None
            raise migration.MigrationError('metadata-file-missing') from None
        if (not stat.S_ISREG(before.st_mode) or stat.S_ISLNK(before.st_mode)
                or getattr(before, 'st_file_attributes', 0) & 0x400):
            raise migration.MigrationError('metadata-file-unsafe')
        if before.st_size > limit or self.bytes + before.st_size > MAX_METADATA_BYTES:
            raise migration.MigrationError('metadata-limit')
        with path.open('rb') as stream:
            raw = stream.read(limit + 1)
        after = path.lstat()
        signature = lambda item: (item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns)
        if len(raw) > limit or signature(before) != signature(after) or not before.st_ino:
            raise migration.MigrationError('metadata-changed')
        self.bytes += len(raw)
        value = {'exists': True, 'identity': [before.st_dev, before.st_ino],
                 'bytes': len(raw), 'modifiedNs': before.st_mtime_ns,
                 'sha256': hashlib.sha256(raw).hexdigest()}
        self.remember(path, value)
        return value, raw

    def text(self, path, *, optional=False, limit=MAX_POINTER_BYTES):
        record, raw = self.file(path, optional=optional, limit=limit)
        if raw is None:
            return record, None
        try:
            return record, raw.decode('utf-8').strip()
        except UnicodeError:
            raise migration.MigrationError('metadata-text-unavailable') from None

    def verify(self):
        previous = dict(self.files)
        reread = _Evidence()
        for path, expected in previous.items():
            actual, _raw = reread.file(path, optional=not expected['exists'])
            if actual != expected:
                raise migration.MigrationError('metadata-changed')


def _reference(text, base, *, file=False):
    if (not isinstance(text, str) or not text or len(text) > MAX_POINTER_BYTES
            or any(ord(character) < 32 for character in text)):
        raise migration.MigrationError('metadata-pointer-invalid')
    value = text.replace('\\', '/')
    if file:
        parent, separator, name = value.rpartition('/')
        if not separator:
            parent, name = '.', value
        elif not parent:
            parent = '/'
        if not name or name in ('.', '..'):
            raise migration.MigrationError('metadata-pointer-invalid')
        return migration._reference_path(parent, base) / name
    return migration._reference_path(value, base)


def _pointer(evidence, marker):
    record, text = evidence.text(marker)
    if not text.startswith('gitdir: '):
        raise migration.MigrationError('metadata-pointer-invalid')
    target = _reference(text[8:], marker.parent)
    return record, text, target


def _listing(text):
    if not isinstance(text, str) or len(text.encode('utf-8')) > MAX_METADATA_BYTES:
        raise migration.MigrationError('registration-list-unavailable')
    result = []
    for group in text.split('\0\0'):
        if not group:
            continue
        record = {}
        for field in group.split('\0'):
            if not field:
                continue
            key, separator, value = field.partition(' ')
            if key in record:
                raise migration.MigrationError('registration-list-invalid')
            record[key] = value if separator else True
        if ('worktree' not in record or not isinstance(record['worktree'], str)
                or not migration.SHA.fullmatch(str(record.get('HEAD', '')))):
            raise migration.MigrationError('registration-list-invalid')
        result.append(record)
    if not 2 <= len(result) <= MAX_MEMBERS:
        raise migration.MigrationError('not-supported-linked-family')
    return result


def _operations(path):
    found = []
    for name in OPERATIONS:
        if os.path.lexists(path / name):
            found.append(name)
    return found


def _metadata(evidence, path):
    result = {}
    for name in ('HEAD', 'index', 'config', 'config.worktree'):
        result[name], _raw = evidence.file(path / name, optional=name != 'HEAD')
    result['operations'] = _operations(path)
    return result


def _proposal(source, member):
    admin = member['administrativeId']
    if admin is None:
        return source + '/archive/permanent-anchor', 'protected-original-anchor'
    if member.get('branch') == 'refs/heads/main':
        return source + '/main', 'logical-default-main'
    old = member.get('relativePath')
    short = admin[len(source) + 1:] if admin.startswith(source + '-') else admin
    if not migration.NAME.fullmatch(short):
        raise migration.MigrationError('destination-name-requires-review')
    if old and old.startswith('_archive/'):
        return source + '/archive/retained/' + short, 'retained-registered-member'
    if old is None:
        return source + '/archive/external/' + short, 'external-registered-member'
    return source + '/worktrees/' + short, 'task-worktree'


def _admin_names(path):
    migration._plain_directory(path)
    names = []
    with os.scandir(path) as entries:
        for entry in entries:
            if len(names) >= MAX_MEMBERS:
                raise migration.MigrationError('registration-limit')
            if not migration.NAME.fullmatch(entry.name):
                raise migration.MigrationError('registration-admin-invalid')
            migration._plain_directory(Path(entry.path))
            names.append(entry.name)
    return sorted(names, key=str.casefold)


def _consumer_snapshot(paths):
    result = []
    for path in paths:
        value = (path / '.git').lstat()
        result.append([str(path), value.st_dev, value.st_ino, value.st_mode,
                       value.st_size, value.st_mtime_ns])
    return sorted(result)


def inspect_family(root, state, source, *, profile=None, activity_probe=None, git=None):
    """Collect bounded evidence without creating state or authorizing a move."""
    observed = datetime.now(timezone.utc).isoformat()
    result = {'schemaVersion': SCHEMA, 'kind': 'workspace-family-readiness',
              'observedAt': observed, 'applySupported': False, 'cutoverReady': False,
              'requiresFreshInspectionBeforeAnyFutureApply': True,
              'inspectionComplete': False, 'evidence': {}, 'proposal': {}, 'blockers': []}
    def block(code, scope=None, *, policy=False):
        value = {'code': code, 'scope': scope, 'kind': 'policy' if policy else 'evidence'}
        if value not in result['blockers']:
            result['blockers'].append(value)
    for reason in ('family-transaction-not-implemented', 'protected-anchor-registry-not-implemented',
                   'cross-os-activity-unverified', 'external-unregistered-consumer-coverage-unverified',
                   'nested-consumer-coverage-unverified', 'family-writer-lock-not-implemented',
                   'configuration-layout-compatibility-unverified'):
        block(reason, policy=True)
    run = git or repositories.git
    def command(path, *args):
        value = run(path, *args, timeout=30, strip=False)
        if not isinstance(value, str):
            raise migration.MigrationError('git-unavailable')
        return value
    evidence = _Evidence()
    current_scope = None
    try:
        root, state, anchor = migration._validate_context(root, state, source)
        current_scope = str(anchor)
        migration._plain_directory(anchor)
        common = migration._plain_directory(anchor / '.git')
        layout = migration._load_state(root, state)
        if any(name.casefold() == source.casefold() for name in ('_archive',)):
            raise migration.MigrationError('invalid-source-name')
        repository = repositories.github_name(command(anchor, 'config', '--get', 'remote.origin.url').strip())
        if not repository or repository.split('/')[-1].casefold() != source.casefold():
            raise migration.MigrationError('repository-container-name-mismatch')
        repository = repository.casefold()
        identity = command(anchor, 'rev-parse', '--show-toplevel', '--path-format=absolute',
                           '--git-common-dir', '--absolute-git-dir').splitlines()
        if (len(identity) != 3 or not migration._same(identity[0], anchor)
                or not all(migration._same(value, common) for value in identity[1:])):
            raise migration.MigrationError('not-structural-original-anchor')
        if workspace_layout.maintenance_reason(root, state, repository):
            block('repository-maintenance-held', repository)
        listed_raw = command(anchor, 'worktree', 'list', '--porcelain', '-z')
        listed = _listing(listed_raw)
        refs = command(anchor, 'for-each-ref', '--format=%(refname)%00%(objectname)%00%(symref)')
        if len(refs.encode('utf-8')) > MAX_METADATA_BYTES:
            raise migration.MigrationError('metadata-limit')
        result['evidence'] = {
            'root': str(root), 'state': str(state), 'repository': repository,
            'rootIdentity': migration._identity(root), 'layoutDigest': migration._digest(layout),
            'originalAnchor': str(anchor), 'commonStore': str(common),
            'commonStoreIdentity': migration._identity(common),
            'refsDigest': migration._digest(refs),
            'gitVersion': command(anchor, '--version').strip(),
            'engine': {'platform': sys.platform, 'adapter': 'injected' if git else 'repositories.git',
                       'executable': None if git else str(repositories.GIT_EXECUTABLE)},
            'commonMetadata': _metadata(evidence, common), 'members': [],
            'coverage': {'estateCheckoutMarkers': 'not-completed', 'registeredAdmins': 'not-completed',
                         'registeredExternalMembers': 'not-completed', 'nestedWorkingTreeConsumers': 'unverified',
                         'outsideUnregisteredConsumers': 'unverified', 'wslWriters': 'unverified',
                         'effectiveGitConfiguration': 'unverified',
                         'bounds': {'members': MAX_MEMBERS, 'metadataBytes': MAX_METADATA_BYTES,
                                    'fileBytes': MAX_FILE_BYTES,
                                    'estateEntries': migration.MAX_DISCOVERY_ENTRIES,
                                    'estateScanSeconds': migration.MAX_SCAN_SECONDS}},
        }
        fact = result['evidence']
        for name in ('packed-refs', 'logs/refs/stash', 'objects/info/alternates'):
            fact[name], _raw = evidence.file(common / name, optional=True)
        if fact['objects/info/alternates']['exists']:
            block('alternate-object-store-requires-review', str(common))
        if os.path.lexists(common / 'modules') or os.path.lexists(anchor / '.gitmodules'):
            block('submodules-require-review', str(anchor))
        admins = common / 'worktrees'
        migration._plain_directory(admins)
        admin_names = _admin_names(admins)
        fact['administrationIdentity'] = migration._identity(admins)
        fact['administrativeIds'] = admin_names
        by_path = {}
        for registration in listed:
            path = migration._reference_path(registration['worktree'], root)
            current_scope = str(path)
            migration._plain_directory(path)
            if _normal(path) in by_path:
                raise migration.MigrationError('duplicate-registration-path')
            by_path[_normal(path)] = (path, registration)
        if _normal(anchor) not in by_path:
            raise migration.MigrationError('original-anchor-not-registered')
        represented = {_normal(anchor)}
        candidates = [(None, anchor, common)]
        for name in sorted(admin_names, key=str.casefold):
            admin = admins / name
            current_scope = str(admin)
            record, raw = evidence.text(admin / 'gitdir')
            marker = _reference(raw, admin, file=True)
            current_scope = str(marker.parent)
            path = migration._plain_directory(marker.parent)
            if marker.name != '.git' or _normal(path) not in by_path or _normal(path) in represented:
                raise migration.MigrationError('registration-membership-mismatch')
            marker_record, marker_raw, pointed_admin = _pointer(evidence, marker)
            commondir_record, commondir_raw = evidence.text(admin / 'commondir')
            pointed_common = _reference(commondir_raw, admin)
            if not migration._same(pointed_admin, admin) or not migration._same(pointed_common, common):
                raise migration.MigrationError('reciprocal-pointer-mismatch')
            represented.add(_normal(path))
            candidates.append((name, path, admin))
            # These exact bytes and identities are future backup/repair inputs.
            by_path[_normal(path)][1]['pointerEvidence'] = {
                'marker': marker_record, 'markerRaw': marker_raw,
                'adminGitdir': record, 'adminGitdirRaw': raw,
                'commondir': commondir_record, 'commondirRaw': commondir_raw,
                'pointerDialect': _dialect(marker_raw[8:]), 'gitdirDialect': _dialect(raw)}
        if represented != set(by_path):
            raise migration.MigrationError('registration-membership-mismatch')
        fact['coverage']['registeredAdmins'] = 'complete-at-observation'
        mappings = []
        for admin_id, path, admin in candidates:
            current_scope = str(path)
            registration = by_path[_normal(path)][1]
            relative = path.relative_to(root).as_posix() if _inside(path, root) else None
            metadata = _metadata(evidence, admin)
            _head_record, raw_head = evidence.text(admin / 'HEAD')
            expected = 'ref: ' + registration['branch'] if registration.get('branch') else registration['HEAD']
            if raw_head != expected:
                raise migration.MigrationError('head-registration-mismatch')
            member = {'path': str(path), 'relativePath': relative, 'directoryIdentity': migration._identity(path),
                      'administrativeId': admin_id, 'adminPath': str(admin),
                      'adminIdentity': migration._identity(admin), 'head': registration['HEAD'],
                      'branch': registration.get('branch'), 'metadata': metadata,
                      'pointerEvidence': registration.get('pointerEvidence')}
            fact['members'].append(member)
            if _inside(state, path):
                block('state-inside-checkout', str(path))
            if metadata['operations']:
                block('git-operation-state-requires-review', str(path))
            if registration.get('locked') or registration.get('prunable') or registration.get('bare'):
                block('registration-state-requires-review', str(path))
            if relative is None or relative.startswith('_archive/'):
                block('external-or-archived-member-requires-review', str(path))
            if os.path.lexists(path / '.gitmodules'):
                block('submodules-require-review', str(path))
            if os.path.lexists(admin / 'info/sparse-checkout'):
                block('sparse-checkout-requires-review', str(path))
            destination, role = _proposal(source, member)
            mappings.append({'source': member['path'], 'destination': destination,
                             'administrativeId': admin_id, 'role': role})
        for index, left in enumerate(fact['members']):
            for right in fact['members'][index + 1:]:
                if _inside(Path(left['path']), Path(right['path'])) or _inside(Path(right['path']), Path(left['path'])):
                    block('overlapping-family-members', left['path'])
        main_members = [member for member in fact['members'] if member['branch'] == 'refs/heads/main']
        if len(main_members) != 1:
            block('ambiguous-default-main')
        elif main_members[0]['administrativeId'] is None:
            block('default-at-original-anchor-layout-unsupported', str(anchor))
        destinations = [mapping['destination'].casefold() for mapping in mappings]
        if len(destinations) != len(set(destinations)):
            block('destination-collision')
        # This iterator covers estate-level checkout markers, including archive
        # and staging. It stops at checkouts, so nested consumers remain unknown.
        consumer_paths = migration._consumer_checkouts(root)
        consumer_snapshot = _consumer_snapshot(consumer_paths)
        isolated = []
        for checkout in consumer_paths:
            current_scope = str(checkout)
            marker = checkout / '.git'
            if marker.is_file():
                _record, _raw, target = _pointer(evidence, marker)
                if _inside(target, common) and _normal(checkout) not in represented:
                    block('unregistered-metadata-consumer', str(checkout))
                absent = migration._isolated_missing_admin(
                    _raw[8:], checkout, [common, anchor, *(Path(member['path']) for member in fact['members'])])
                if absent is not None:
                    isolated.append({'checkout': str(checkout), 'administrationPath': str(absent),
                                     'reason': 'missing-unrelated-administration'})
                    continue
                migration._plain_directory(target)
            else:
                target = migration._plain_directory(marker)
            if not (target / 'commondir').exists():
                continue
            _record, raw = evidence.text(target / 'commondir')
            target_common = _reference(raw, target)
            if _inside(target_common, common) and _normal(checkout) not in represented:
                block('unregistered-metadata-consumer', str(checkout))
            migration._plain_directory(target_common)
        fact['coverage']['estateCheckoutMarkers'] = 'complete-at-observation'
        fact['coverage']['isolatedDanglingConsumers'] = isolated
        fact['coverage']['foreignAdministration'] = 'partial-with-isolated-dangling-admins' if isolated else 'complete-at-observation'
        fact['coverage']['registeredExternalMembers'] = 'complete-at-observation'
        fact['coverage']['observedEstateCheckoutMarkers'] = len(consumer_paths)
        fact['coverage']['estateMarkerPaths'] = sorted(str(path) for path in consumer_paths)
        fact['coverage']['estateMarkerDigest'] = migration._digest(consumer_snapshot)
        fact['activity'] = []
        for member in fact['members']:
            current_scope = member['path']
            activity = migration._activity(Path(member['path']), profile, state, activity_probe)
            fact['activity'].append({'path': member['path'], **activity})
            if not activity['allow']:
                block(activity['reason'], member['path'])
        # Re-read all captured metadata and both Git views to detect a changing
        # observation. This is evidence stability, never an exclusive idle lock.
        current_scope = str(common)
        evidence.verify()
        if _consumer_snapshot(migration._consumer_checkouts(root)) != consumer_snapshot:
            raise migration.MigrationError('metadata-changed')
        for path, expected_identity in ((root, fact['rootIdentity']), (common, fact['commonStoreIdentity']),
                                        (admins, fact['administrationIdentity'])):
            migration._plain_directory(path)
            if migration._identity(path) != expected_identity:
                raise migration.MigrationError('metadata-changed')
        if _admin_names(admins) != admin_names:
            raise migration.MigrationError('metadata-changed')
        for member in fact['members']:
            current_scope = member['path']
            migration._plain_directory(Path(member['path']))
            migration._plain_directory(Path(member['adminPath']))
            if (migration._identity(Path(member['path'])) != member['directoryIdentity']
                    or migration._identity(Path(member['adminPath'])) != member['adminIdentity']
                    or _operations(Path(member['adminPath'])) != member['metadata']['operations']):
                raise migration.MigrationError('metadata-changed')
        current_scope = str(anchor)
        if (command(anchor, 'worktree', 'list', '--porcelain', '-z') != listed_raw
                or command(anchor, 'for-each-ref', '--format=%(refname)%00%(objectname)%00%(symref)') != refs):
            raise migration.MigrationError('metadata-changed')
        fact['stableDuringInspection'] = True
        result['proposal'] = {'container': str(root / source), 'containerCurrentlyOriginalAnchor': True,
                              'logicalDefault': source + '/main',
                              'protectedAnchor': source + '/archive/permanent-anchor',
                              'physicalStoreConversion': False,
                              'destinationFilesystemAssessment': 'unverified-until-staged-container-exists',
                              'members': mappings}
        result['inspectionComplete'] = True
    except migration.MigrationError as error:
        block(error.reason, current_scope)
    except (OSError, ValueError, TypeError, UnicodeError):
        block('family-evidence-unavailable', current_scope)
    result['evidenceDigest'] = migration._digest(result['evidence'])
    result['proposalDigest'] = migration._digest(result['proposal'])
    result['digest'] = migration._digest(result)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', required=True, type=Path)
    parser.add_argument('--state', required=True, type=Path)
    parser.add_argument('--source', required=True)
    parser.add_argument('--profile', type=Path)
    args = parser.parse_args(argv)
    result = inspect_family(args.root, args.state, args.source, profile=args.profile)
    print(json.dumps(result, sort_keys=True, indent=2))
    return 0 if result['inspectionComplete'] else 2


if __name__ == '__main__':
    sys.exit(main())
