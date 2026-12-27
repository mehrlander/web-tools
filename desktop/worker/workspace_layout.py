"""Bounded discovery and shared paths for flat and repository-container layouts.

Only immediate checkouts, <repository>/main and
<repository>/worktrees/<task> are recognized. Git working folders are leaves.
The optional state manifest preserves checkout identities across verified moves
and stops writers while a repository family is being moved.
"""
import hashlib
import copy
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
if __package__:
    from . import workspace_writer as _writer
else:
    import workspace_writer as _writer

MAX_CHECKOUTS = 256
MAX_CHILDREN = 4096
MAX_MANIFEST_BYTES = 1_048_576
MAX_ALIASES = 2048
REPOSITORY = re.compile(r'[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}')


def valid_relative(value):
    return _writer.valid_relative(value)


def _plain(path):
    try:
        path = Path(path)
        return all(stat.S_ISDIR(value.st_mode) and not stat.S_ISLNK(value.st_mode)
                   and not getattr(value, 'st_file_attributes', 0) & 0x400
                   for value in (item.lstat() for item in (path, *path.parents)))
    except (OSError, ValueError):
        return False


def _marker(path):
    try:
        value = (path / '.git').lstat()
        return (stat.S_ISDIR(value.st_mode) or stat.S_ISREG(value.st_mode)) and not stat.S_ISLNK(value.st_mode) and not getattr(value, 'st_file_attributes', 0) & 0x400
    except OSError:
        return False


def _has_marker(path):
    try:
        (path / '.git').lstat()
        return True
    except OSError:
        return False


def checkout_relative(root, path):
    try:
        root, path = Path(root).resolve(), Path(path).resolve()
        relative = path.relative_to(root).as_posix()
        return relative if valid_relative(relative) else None
    except (OSError, ValueError):
        return None


def display_name(relative):
    return PurePosixPath(relative).name


def _children(path):
    try:
        # Bound traversal even if the root contains an unexpected number of files.
        with os.scandir(path) as entries:
            names = []
            for index, entry in enumerate(entries):
                if index >= MAX_CHILDREN:
                    return []
                if entry.name.casefold() == '_archive' or entry.name.startswith('.workspace-migration-'):
                    continue
                names.append(Path(path) / entry.name)
        return sorted(names, key=lambda item: item.name.casefold())
    except OSError:
        return []


def discover_checkouts(root, folders=None):
    root = Path(root)
    if not _plain(root):
        return []
    if folders is not None:
        if not isinstance(folders, (list, tuple)) or len(folders) > MAX_CHECKOUTS or any(not valid_relative(name) for name in folders):
            return []
        paths = []
        for name in sorted(set(folders)):
            path = root.joinpath(*name.split('/'))
            # Do not let --checkout cross a legacy checkout or a linked parent.
            ancestors = [root.joinpath(*name.split('/')[:i]) for i in range(1, len(name.split('/'))) ]
            if _plain(path) and _marker(path) and not any(_has_marker(parent) for parent in ancestors) and checkout_relative(root, path) == name:
                paths.append(path)
        return paths[:MAX_CHECKOUTS]
    paths = []
    for top in _children(root):
        if not _plain(top):
            continue
        if _has_marker(top):
            if _marker(top):
                paths.append(top)
        else:
            main = top / 'main'
            if _plain(main) and _marker(main):
                paths.append(main)
            tasks = top / 'worktrees'
            if _plain(tasks) and not _has_marker(tasks):
                paths.extend(path for path in _children(tasks) if _plain(path) and _marker(path))
        if len(paths) >= MAX_CHECKOUTS:
            break
    return sorted((path for path in paths if checkout_relative(root, path)), key=lambda path: checkout_relative(root, path).casefold())[:MAX_CHECKOUTS]


def resolve_repository(root, name):
    """Prefer the container main, retaining both historical default folder names."""
    if not valid_relative(name) or '/' in name:
        return None
    for relative in (name + '/main', name + '-main', name):
        paths = discover_checkouts(root, [relative])
        if paths:
            return paths[0]
    return None


def _normal(path):
    return os.path.normcase(str(Path(path).resolve())).casefold()


LayoutError = _writer.LayoutError


def _digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=True, separators=(',', ':')).encode()).hexdigest()


def validate_layout_document(root, value):
    return _writer.validate_layout_document(root, value)


def load_layout_document(root, state):
    return _writer.load_layout_document(root, state)


def load_layout(root, state):
    """Legacy projection; unsupported or corrupt state never authorizes writes."""
    try:
        value = load_layout_document(root, state)
        return {**value, 'valid': True, 'maintenance': {repo.casefold(): record for repo, record in value['maintenance'].items()}}
    except LayoutError:
        return {'valid': False, 'aliases': {}, 'maintenance': {}}


def _foreign_layout(value, family_id, repository, owned_aliases):
    value = copy.deepcopy(value)
    for field in ('schemaVersion', 'writerProtocol', 'rootIdentity'):
        value.pop(field, None)
    value.setdefault('families', {}).pop(family_id, None)
    for path in owned_aliases:
        value['aliases'].pop(path, None)
    value['maintenance'].pop(repository, None)
    return value


def prepare_family_layout_patch(root, layout, family_record, aliases, *, store_identity, owner):
    store_key, identity_for = _writer.store_key, _writer.store_identity
    layout = validate_layout_document(root, layout)
    family_id = store_key(store_identity)
    before_family = copy.deepcopy(layout.get('families', {}).get(family_id))
    if not isinstance(owner, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:-]{15,127}', owner) or not isinstance(aliases, dict):
        raise LayoutError('workspace-layout-unavailable')
    if family_record is None:
        if before_family is None or before_family.get('storeIdentity') != store_identity:
            raise LayoutError('workspace-layout-unavailable')
        repository = before_family.get('repository')
    else:
        if not isinstance(family_record, dict) or family_record.get('storeIdentity') != store_identity:
            raise LayoutError('workspace-layout-unavailable')
        repository = family_record.get('repository')
    owned = set(aliases)
    if before_family:
        owned.update(member['path'] for member in before_family['members'] if member['role'] != 'protected-original-anchor')
    before = {path: layout['aliases'].get(path) for path in sorted(owned)}
    after = {path: aliases.get(path) for path in sorted(owned)}
    candidate = copy.deepcopy(layout)
    candidate.update(schemaVersion=2, writerProtocol=1, rootIdentity=identity_for(root))
    if family_record is None:
        candidate.setdefault('families', {}).pop(family_id, None)
    else:
        candidate.setdefault('families', {})[family_id] = copy.deepcopy(family_record)
    for path, original in after.items():
        candidate['aliases'].pop(path, None)
        if original is not None:
            candidate['aliases'][path] = original
    validate_layout_document(root, candidate)
    patch = {'kind': 'workspace-family-layout-patch', 'schemaVersion': 1, 'familyId': family_id,
             'repository': repository, 'owner': owner, 'storeIdentity': copy.deepcopy(store_identity),
             'beforeFamily': before_family, 'afterFamily': copy.deepcopy(family_record),
             'beforeAliases': before, 'afterAliases': after,
             'beforeHeader': {key: copy.deepcopy(layout[key]) for key in ('schemaVersion', 'writerProtocol', 'rootIdentity') if key in layout},
             'foreignDigest': _digest(_foreign_layout(layout, family_id, repository, owned))}
    patch['digest'] = _digest(patch)
    return patch


def apply_family_layout_patch(root, current_layout, patch, *, owner, reverse=False):
    current = validate_layout_document(root, current_layout)
    try:
        unsigned = {key: value for key, value in patch.items() if key != 'digest'}
        if (patch['kind'] != 'workspace-family-layout-patch' or patch['schemaVersion'] != 1
                or patch['digest'] != _digest(unsigned) or patch['owner'] != owner):
            raise LayoutError('workspace-layout-unavailable')
        family_id, repository = patch['familyId'], patch['repository']
        before, after = ('after', 'before') if reverse else ('before', 'after')
        own_aliases = patch[before + 'Aliases']
        if _digest(_foreign_layout(current, family_id, repository, own_aliases)) != patch['foreignDigest']:
            raise LayoutError('workspace-layout-unavailable')
        hold = current['maintenance'].get(repository)
        if hold is not None and (hold.get('owner') != owner or hold.get('familyId', family_id) != family_id):
            raise LayoutError('workspace-layout-unavailable')
        if (current.get('families', {}).get(family_id) == patch[after + 'Family']
                and all(current['aliases'].get(path) == expected for path, expected in patch[after + 'Aliases'].items())):
            return current
        if (current.get('families', {}).get(family_id) != patch[before + 'Family']
                or any(current['aliases'].get(path) != expected for path, expected in own_aliases.items())):
            raise LayoutError('workspace-layout-unavailable')
        result = copy.deepcopy(current)
        result.update(schemaVersion=2, writerProtocol=1, rootIdentity=_writer.store_identity(root))
        result.setdefault('families', {}).pop(family_id, None)
        if patch[after + 'Family'] is not None:
            result['families'][family_id] = copy.deepcopy(patch[after + 'Family'])
        for path, original in patch[after + 'Aliases'].items():
            result['aliases'].pop(path, None)
            if original is not None:
                result['aliases'][path] = original
        if reverse and patch['beforeHeader']['schemaVersion'] == 1:
            result.pop('families', None); result.pop('writerProtocol', None); result.pop('rootIdentity', None)
            result['schemaVersion'] = 1
        return validate_layout_document(root, result)
    except (KeyError, TypeError, ValueError):
        raise LayoutError('workspace-layout-unavailable') from None


def checkout_identity(root, path, state=None):
    relative = checkout_relative(root, path)
    layout = load_layout(root, state)
    original = layout['aliases'].get(relative, relative) if layout['valid'] else relative
    identity = Path(root).joinpath(*original.split('/')) if original else Path(path)
    return hashlib.sha256(str(identity.resolve()).lower().encode('utf-8')).hexdigest()[:24]


def maintenance_reason(root, state, repo):
    layout = load_layout(root, state)
    if not layout['valid']:
        return 'workspace-layout-unavailable'
    if not isinstance(repo, str):
        return None
    for name in layout['maintenance']:
        if name == repo.casefold() or hashlib.sha256(name.encode('utf-8')).hexdigest()[:24] == repo:
            return 'workspace-maintenance'
    return None
