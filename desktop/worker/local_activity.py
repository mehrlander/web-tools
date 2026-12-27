"""Publish observed local work and captured prose through named Git objects.

Working files and indexes are never staged, switched, reset, moved or deleted.
"""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import shutil
import subprocess
import tempfile
import time

import lenovo_inventory as inventory
import local_sessions
import local_session_store as session_store
import local_session_collect as session_collect
import local_session_codec as session_codec
import repositories
import repository_cache
import workspace_layout

TARGET = 'state/local-work.json'
PUBLICATION_YIELD_SECONDS = 0.25
SKIP = {'.git', 'node_modules', '.pnpm-store', '.venv', 'venv', '__pycache__', 'test-temp', 'browser-temp', 'bin', 'obj'}


def stamp():
    return datetime.now(timezone.utc).isoformat()


def discover(roots, budget=15000):
    """Bounded walk includes old thread checkouts without following links."""
    entries, loose, remaining = [], [], budget
    for label, root, depth in roots:
        if not root.is_dir():
            loose.append({'scope': label, 'state': 'unavailable'})
            continue
        stack = [(root, 0)]
        while stack and remaining > 0:
            path, level = stack.pop()
            remaining -= 1
            try:
                if path.is_symlink() or inventory.linked(path.lstat()): continue
                if (path / '.git').exists():
                    entries.append({'id': repositories.key(str(path.resolve()).casefold()), 'path': path,
                                    'scope': label, 'relative': path.relative_to(root).as_posix()})
                    continue
                children = list(path.iterdir())
                # Code projects and legacy thread folders are useful units even
                # when no Git metadata was ever created for their work.
                if (label == 'code' and level == 1) or (label == 'threads' and level == 2):
                    files = [p for p in children if p.is_file() and not p.is_symlink()]
                    if files:
                        loose.append({'scope': label, 'path': path.relative_to(root).as_posix(),
                                      'state': 'observed', 'files': len(files),
                                      'examples': sorted(p.name for p in files)[:12], 'coverage': 'immediate files'})
                if level < depth:
                    stack.extend((p, level + 1) for p in sorted(children, reverse=True) if p.name not in SKIP and p.is_dir())
            except OSError:
                loose.append({'scope': label, 'path': path.relative_to(root).as_posix(), 'state': 'unavailable'})
    return entries, loose, remaining > 0


def discover_repositories(root, state=None):
    """Discover active Git checkouts under the repositories root."""
    root = Path(root)
    if not root.is_dir():
        return [], False
    state_path = Path(state) if state is not None else None
    entries = []
    for path in workspace_layout.discover_checkouts(root):
        relative = workspace_layout.checkout_relative(root, path) or path.name[:256]
        checkout_id = workspace_layout.checkout_identity(root, path, state_path)
        entries.append({'id': checkout_id, 'path': path, '_root': root, '_state': state_path,
                        'scope': 'repositories', 'relative': relative})
    return entries, True


def common_directory(path):
    """Read standard worktree pointers, falling back to Git for other layouts."""
    if any(os.environ.get(name) for name in ('GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE')): return None
    try:
        directory = path / '.git'
        if directory.is_file():
            if directory.stat().st_size > 32768: return None
            pointer = directory.read_text(encoding='utf-8').rstrip('\r\n')
            if not pointer.startswith('gitdir: '): return None
            directory = path / pointer[8:]
        common = directory / 'commondir'
        if common.is_file():
            if common.stat().st_size > 32768: return None
            directory = directory / common.read_text(encoding='utf-8').rstrip('\r\n')
        return directory.resolve().as_posix() if directory.is_dir() else None
    except (OSError, ValueError, UnicodeError): return None


def observe(entry, state, comparisons=None):
    path = entry['path']
    state_path = Path(state)
    entry.setdefault('_root', path.parent)
    entry.setdefault('_state', state_path)
    entry['repo'] = repositories.github_name(repositories.git(path, 'config', '--get', 'remote.origin.url'))
    common = common_directory(path) or repositories.git(path, 'rev-parse', '--path-format=absolute', '--git-common-dir')
    entry['common'] = repositories.key(str(common or path).casefold())
    row = repositories.local_status(entry, activity=True)
    repo_key = repositories.key(entry['repo'].lower()) if entry['repo'] else row['key']
    source = repositories.read_source(state_path, repo_key)
    cache = repository_cache.load_comparisons(state_path, row['key'], comparisons if isinstance(comparisons, dict) else {})
    tracked = repositories.compare(entry, row, repositories.tracking_branch(row, source), source, cache)
    main = repositories.compare(entry, row, source.get('defaultBranch'), source, cache)
    row['main'] = main
    branch_status = repositories.branch_status(entry, row, source, cache)
    online = 'unknown'
    tips = source.get('tips', {}) if source.get('checkedAt') else {}
    contained = None
    if row['head'] and tips and row['head'] not in tips.values():
        contained = repositories.git(path, 'for-each-ref', '--contains', row['head'], '--format=%(objectname)')
    if row['head'] and (row['head'] in tips.values() or contained is not None and any(oid in tips.values() for oid in contained.splitlines())):
        online = 'pushed'
    elif tracked['ahead'] is not None and tracked['ahead'] > 0:
        online = 'local-commits'
    return {'id': entry['id'], 'scope': entry['scope'], 'path': entry['relative'], 'displayName': row['displayName'],
            'repo': entry['repo'], 'store': entry['common'], 'branch': row['branch'], 'head': row['head'],
            'changed': row['changed'], 'untracked': row['untracked'], 'conflicts': row['conflicts'],
            'ignored': row['ignored'], 'publication': online,
            'integration': 'incorporated' if main['ahead'] == 0 else 'unknown',
            'tracked': tracked, 'main': main, 'branchStatus': branch_status, 'mainSync': None,
            'checkedAt': source.get('checkedAt'), 'stashes': row['stashes'],
            'notice': source.get('notice'), 'state': 'ready' if row['changed'] is not None else 'unavailable',
            '_repoKey': repo_key}


def _attach_main_sync(rows, state_path):
    grouped = {}
    for row in rows:
        repo_key = row.pop('_repoKey', None)
        if repo_key:
            grouped.setdefault(repo_key, []).append(row)
    for repo_key, group in grouped.items():
        source = repositories.read_source(state_path, repo_key)
        sync_obs = repositories.main_sync_observation(
            source, [{'name': r['path'], 'branch': r['branch'], 'head': r['head']} for r in group])
        if sync_obs is not None:
            folder = sync_obs.get('folder')
            if folder is not None:
                target = next((r for r in group if r['path'] == folder), None)
            else:
                default_branch = source.get('defaultBranch')
                target = next((r for r in group if r['branch'] == default_branch), None) or group[0]
            if target is not None:
                target['mainSync'] = sync_obs
    for row in rows:
        if row.get('mainSync') is None:
            row.pop('mainSync', None)


def _session_checkout_aliases(entries):
    """Project cached path-based links onto the current workspace identities."""
    aliases = {entry['id']: entry['id'] for entry in entries}
    for entry in entries:
        # Earlier observations hashed the physical path without layout aliases.
        # Keep canonical IDs authoritative if a historical path was reused.
        previous = repositories.key(str(entry['path'].resolve()).casefold())
        aliases.setdefault(previous, entry['id'])
    return aliases


def build(root, state, profile, legacy=False, limit=1024, durable=False):
    state_path = Path(state)
    entries, complete = discover_repositories(root, state_path)
    legacy_comparisons = repository_cache.load_legacy(state_path)
    with ThreadPoolExecutor(max_workers=8) as pool:
        rows = list(pool.map(lambda e: observe(e, state_path, legacy_comparisons), entries))
    _attach_main_sync(rows, state_path)
    records, coverage = [], []
    if durable:
        saved, status = session_collect.collect(profile, entries, state, limit=limit)
        coverage.append(status)
        summaries = saved
    else:
        for reader in (local_sessions.codex, local_sessions.gemini):
            try:
                found, status = reader(profile, entries, limit)
                records.extend(found)
                coverage.append(status)
            except (sqlite3.Error, OSError, ValueError, TypeError):
                coverage.append({'provider': reader.__name__, 'state': 'unavailable'})
        summaries = [session_store.summary(p, r) for p, r in records]
    checkout_aliases = _session_checkout_aliases(entries)
    for row in rows:
        row['sessions'] = [{key: r[key] for key in ('id', 'provider', 'title', 'ended')}
                           for r in summaries if any(checkout_aliases.get(p.get('checkout')) == row['id']
                                                     for p in r.get('repos') or [])]
    # Stashes belong to the shared Git store, not each worktree.
    stores = {}
    for row in rows:
        if row['store'] not in stores or stores[row['store']]['stashes'] is None:
            stores[row['store']] = {'id': row['store'], 'repo': row['repo'], 'stashes': row.pop('stashes')}
        else: row.pop('stashes')
    return {'schema': 1, 'observedAt': stamp(), 'machine': os.environ.get('COMPUTERNAME', 'Lenovo'),
            'coverage': {'complete': complete, 'roots': ['repositories'], 'sessions': coverage},
            'checkouts': rows, 'stores': list(stores.values()), 'standalone': [],
            'sessions': summaries}, records


def _validate_files(files):
    changes = {}
    for path, body in files.items():
        if session_codec.is_chunk_path(path):
            session_codec.validate_chunk_file(path, body)
        elif not re.fullmatch(r'(?:state/local-work\.json|sessions/\d{4}/\d{2}/\d{4}-\d{2}-\d{2}-[0-9a-f]+\.json)', path):
            raise ValueError('Unapproved capture destination')
        branch = changes
        parts = path.split('/')
        for part in parts[:-1]:
            branch = branch.setdefault(part, {})
        branch[parts[-1]] = path
    return changes


def _write_blobs(repository, files):
    # One process writes the batch, including unchanged records. Temporary files
    # contain only the captured bytes and never enter the repository checkout.
    with tempfile.TemporaryDirectory(prefix='local-conversation-') as scratch:
        paths = []
        for index, body in enumerate(files.values()):
            path = Path(scratch) / str(index)
            path.write_bytes(body)
            paths.append(path.as_posix())
        hashes = inventory.text(repository, 'hash-object', '-w', '--no-filters', '--stdin-paths',
                                data=('\n'.join(paths) + '\n').encode('utf-8')).splitlines() if paths else []
        if len(hashes) != len(files) or any(not re.fullmatch(r'[0-9a-f]{40,64}', oid) for oid in hashes):
            raise inventory.InventoryError('Captured object batch unavailable')
        return dict(zip(files, hashes))


def _replace_files(repository, base, files, *, blobs=None):
    """Rewrite only named leaves using pre-written or freshly hashed Git blobs."""
    changes = _validate_files(files)
    if blobs is None:
        blobs = _write_blobs(repository, files)

    def rewrite(revision, additions):
        existing = inventory.tree(repository, revision) if revision else {}
        for name, value in additions.items():
            key = name.encode()
            old = existing.get(key)
            if isinstance(value, dict):
                if old and b' tree ' not in old:
                    raise ValueError('Capture parent is not a tree')
                oid = old.split(b'\t')[0].split()[2].decode() if old else None
                sha = rewrite(oid, value)
                existing[key] = b'040000 tree ' + sha.encode() + b'\t' + key
            else:
                if old and not old.startswith(b'100644 blob '):
                    raise ValueError('Capture destination is not a file')
                if old and session_codec.is_chunk_path(value) and old.split(b'\t')[0].split()[2].decode() != blobs[value]:
                    raise ValueError('Existing evidence sidecar identity differs')
                existing[key] = b'100644 blob ' + blobs[value].encode() + b'\t' + key
        return inventory.text(repository, 'mktree', '-z', data=b'\0'.join(existing.values()) + b'\0')

    return rewrite(base, changes)


def replace_files(repository, base, files):
    """Rewrite only named leaves, preserving all other tree entries."""
    return _replace_files(repository, base, files)


_DEFAULT_REPLACE_FILES = replace_files


def github_api(gh, endpoint, method='GET', payload=None):
    command = [gh, 'api', endpoint, '--method', method, '--include', '-H', 'Accept: application/vnd.github+json']
    if payload is not None: command.extend(['--input', '-'])
    response = subprocess.run(command, input=json.dumps(payload).encode() if payload is not None else None,
                              capture_output=True, timeout=90, env={**os.environ, 'GH_PROMPT_DISABLED': '1'})
    status = re.match(rb'HTTP/\S+\s+(\d+)', response.stdout)
    separator = re.search(rb'\r?\n\r?\n', response.stdout)
    if not status or not separator: raise inventory.InventoryError('Snapshot response unavailable')
    return int(status[1]), json.loads(response.stdout[separator.end():])


def publish_snapshot(gh, body, subject):
    endpoint = 'repos/mehrlander/web-tools-private/contents/' + TARGET
    for attempt in range(4):
        status, current = github_api(gh, endpoint + '?ref=background')
        if status not in (200, 404): break
        payload = {'branch': 'background', 'content': base64.b64encode(body).decode(),
                   'message': subject + '\n\nCo-Authored-By: Codex <codex@openai.com>\n'}
        if status == 200:
            if current.get('type') != 'file' or current.get('path') != TARGET:
                raise inventory.InventoryError('Snapshot destination is not a file')
            payload['sha'] = current['sha']
            if current.get('encoding') == 'base64':
                previous = base64.b64decode(current.get('content', ''))
                if previous == body: return 'unchanged'
                try:
                    before = datetime.fromisoformat(json.loads(previous)['observedAt'])
                    candidate = datetime.fromisoformat(json.loads(body)['observedAt'])
                    if before > candidate: return 'superseded'
                except (ValueError, KeyError, TypeError): pass
        status, _ = github_api(gh, endpoint, 'PUT', payload)
        if status in (200, 201): return 'published'
        if status not in (409, 422): break
        time.sleep(.25 * (attempt + 1))
    raise inventory.InventoryError('Snapshot publication unavailable; no working files changed')


@contextmanager
def _acquire_lease(acquire):
    """Acquire the mutation lease, retrying briefly on transient updater contention."""
    if acquire is None:
        yield
        return
    from workspace_writer import WriterBlocked
    with ExitStack() as stack:
        for attempt in range(4):
            try:
                stack.enter_context(acquire())
                break
            except WriterBlocked as error:
                if error.reason != 'updater-busy' or attempt == 3:
                    raise
            time.sleep(.25 * (attempt + 1))
        yield


def _prepare_files(repository, files):
    """Validate incoming sidecars and decode session candidates once."""
    static_files, candidates = {}, []

    def load_chunk(descriptor):
        if descriptor['path'] in files:
            return files[descriptor['path']]
        return inventory.git(repository, 'cat-file', 'blob', descriptor['blob'])

    for path, body in files.items():
        if session_codec.is_chunk_path(path):
            session_codec.validate_chunk_file(path, body)
            static_files[path] = body
        elif path.startswith('sessions/'):
            value = body if isinstance(body, dict) and 'evidence_encoding' not in body else session_codec.decode(
                body, load_chunk=load_chunk)
            if value.get('format') == local_sessions.FORMAT:
                if path != local_sessions.record_path(value):
                    raise ValueError('Candidate path does not match its session identity')
                candidates.append((path, value))
            else:
                static_files[path] = body
        else:
            static_files[path] = body
    return static_files, candidates


def _prior_oids(repository, revision, candidates):
    """Return existing archive blob OIDs for candidate short IDs at revision."""
    wanted = {record['short'] for _, record in candidates}
    tree = inventory.git(repository, 'ls-tree', '-rz', revision, '--', 'sessions')
    oids = {}
    for line in tree.split(b'\0'):
        if not line:
            continue
        meta, path_bytes = line.split(b'\t', 1)
        path = path_bytes.decode('utf-8')
        match = session_store.RECORD_PATH.fullmatch(path)
        if match and match[1] in wanted:
            parts = meta.split()
            if parts[1] != b'blob':
                raise ValueError('Session path does not name a blob')
            oids[path] = parts[2].decode()
    return oids


def _fetch_base(repository, branch):
    inventory.git(repository, 'fetch', '--quiet', '--no-tags', '--no-prune', '--no-prune-tags',
                  '--no-recurse-submodules', '--no-auto-maintenance', '--no-write-fetch-head',
                  '--refmap=', 'origin', f'+refs/heads/{branch}:refs/remotes/origin/{branch}')
    return inventory.text(repository, 'rev-parse', f'refs/remotes/origin/{branch}')


def _snapshot_state(repository, base, candidate_bytes):
    try:
        previous = inventory.git(repository, 'cat-file', 'blob', f'{base}:{TARGET}')
    except inventory.InventoryError:
        return None
    if previous == candidate_bytes:
        return 'unchanged'
    try:
        before = datetime.fromisoformat(json.loads(previous)['observedAt'])
        candidate = datetime.fromisoformat(json.loads(candidate_bytes)['observedAt'])
        if before > candidate:
            return 'superseded'
    except (ValueError, KeyError, TypeError):
        pass
    return None


def _publish(repository, files, branch, subject, *, acquire=None, reread=()):
    if branch not in ('main', 'background') or not inventory.approved_origin(repository):
        raise ValueError('Private capture destination unavailable')
    static_files, candidates = _prepare_files(repository, files)
    prepared, written = None, None
    for attempt in range(4):
        with _acquire_lease(acquire):
            base = _fetch_base(repository, branch)
            if TARGET in static_files:
                status = _snapshot_state(repository, base, static_files[TARGET])
                if status is not None:
                    return status
            current_oids = _prior_oids(repository, base, candidates) if candidates else {}
        if reread:
            # Main had these records and no longer does, so they were archived.
            # Reading the same thread again must not bring one back.
            held = {session_store.RECORD_PATH.fullmatch(path)[1] for path in current_oids}
            candidates = [(path, record) for path, record in candidates
                          if path not in reread or record['short'] in held]
            if not candidates and not static_files:
                return 'unchanged'

        if written is None or written[0] != current_oids:
            if prepared is None or prepared[0] != current_oids:
                additions = dict(static_files)
                if candidates:
                    # Reconcile and pack gzip sidecars outside the writer lease so
                    # large records do not block other publishers.
                    for path, record in session_store.reconcile(repository, base, candidates, inventory.git):
                        additions.update(session_codec.archive_files(path, record))
                prepared = (current_oids, additions)
                written = None

        stale = False
        push_failed = False
        with _acquire_lease(acquire):
            if acquire is not None and candidates:
                base = _fetch_base(repository, branch)
                if _prior_oids(repository, base, candidates) != prepared[0]:
                    stale = True
            if not stale:
                if replace_files is _DEFAULT_REPLACE_FILES:
                    if written is None or written[0] != prepared[0]:
                        written = (prepared[0], prepared[1], _write_blobs(repository, prepared[1]))
                    tree = _replace_files(repository, base, written[1], blobs=written[2])
                else:
                    tree = replace_files(repository, base, prepared[1])
                if tree == inventory.text(repository, 'rev-parse', base + '^{tree}'):
                    return 'unchanged'
                commit = inventory.text(repository, 'commit-tree', tree, '-p', base,
                                        data=(subject + '\n\nCo-Authored-By: Codex <codex@openai.com>\n').encode())
                try:
                    inventory.git(repository, 'push', '--quiet', 'origin', f'{commit}:refs/heads/{branch}', timeout=300)
                    return 'published'
                except inventory.InventoryError:
                    push_failed = True
        if stale or push_failed:
            time.sleep(.25 * (attempt + 1))
    raise inventory.InventoryError('Publication unavailable; no working files changed')


def publish(repository, files, branch, subject, *, root=None, state=None, dispatch=None, lease=None, reread=()):
    from workspace_writer import mutation_lease, WriterBlocked
    if root is None or state is None:
        raise inventory.InventoryError('Workspace writer state unavailable')
    options = {'reread': reread} if reread else {}
    try:
        if lease is not None:
            with mutation_lease(root, state, repository, dispatch=dispatch, lease=lease):
                return _publish(repository, files, branch, subject, **options)
        acquire = lambda: mutation_lease(root, state, repository, dispatch=dispatch)
        # Validate admission before reading or decoding candidate payloads.
        with _acquire_lease(acquire):
            pass
        return _publish(repository, files, branch, subject, acquire=acquire, **options)
    except WriterBlocked as error:
        raise inventory.InventoryError(error.reason) from None


def _run(root, state, profile, push=False, legacy=False, limit=32, *, dispatch=None):
    snapshot, _ = build(root, state, profile, legacy, limit, durable=True)
    encode = session_store.encode
    # Persist locally before any network operation, so a failed publish can retry.
    state.mkdir(parents=True, exist_ok=True)
    temporary = state / 'local-work.next'
    temporary.write_bytes(encode(snapshot))
    temporary.replace(state / 'local-work.json')
    result = {'checkouts': len(snapshot['checkouts']), 'sessions': len(snapshot['sessions']), 'observedAt': snapshot['observedAt']}
    if push:
        from workspace_layout import resolve_repository
        repository = resolve_repository(root, 'web-tools-private')
        if repository is None:
            raise inventory.InventoryError('Private capture destination unavailable')
        # Conversations go to the captured store's main, consumed by Sessions.
        # Observation metadata stays with the existing background inventory.
        published = 0
        batch_error = None
        for batch in session_store.pending(state):
            try:
                outcome = publish(repository, {p: r for p, r, _ in batch}, 'main', 'Capture local conversations',
                                  root=root, state=state, dispatch=dispatch, reread=session_store.rereads(state, batch))
            except inventory.InventoryError as error:
                if batch_error is None:
                    batch_error = error
                continue
            if batch and outcome in ('published', 'unchanged'):
                session_store.acknowledge(state, batch)
                published += len(batch)
                # publish() has released the private store lease. Give another
                # publisher a turn before the next record batch or snapshot.
                time.sleep(PUBLICATION_YIELD_SECONDS)
        result['records'] = published
        result['snapshot'] = publish(repository, {TARGET: encode(snapshot)}, 'background', 'Observe local work',
                                     root=root, state=state, dispatch=dispatch)
        if batch_error is not None:
            raise batch_error
    return result


def run(root, state, profile, push=False, legacy=False, limit=32):
    from workspace_writer import dispatch_lease, WriterBlocked
    try:
        with dispatch_lease(root, state) as dispatch:
            return _run(root, state, profile, push, legacy, limit, dispatch=dispatch)
    except WriterBlocked as error:
        raise inventory.InventoryError(error.reason) from None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--state', type=Path, required=True)
    parser.add_argument('--profile', type=Path, default=Path.home())
    parser.add_argument('--publish', action='store_true')
    parser.add_argument('--no-legacy', action='store_true')
    parser.add_argument('--limit', type=int, default=32, help='Threads attempted per pass; durable cursors continue later')
    args = parser.parse_args()
    print(json.dumps(run(args.root, args.state, args.profile, args.publish, False, max(1, min(args.limit, 1024)))))


if __name__ == '__main__': main()
