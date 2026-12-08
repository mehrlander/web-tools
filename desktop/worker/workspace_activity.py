"""Conservative, read-only workspace activity evidence for unattended updates.

These provider stores are observations, not a lease held by editors. Missing,
unreadable or incomplete installed-provider evidence never proves a folder idle.
Only lifecycle metadata is inspected; messages are neither returned nor saved.
"""
from datetime import datetime, timezone
from contextlib import closing
import json
import hashlib
import math
import ntpath
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import time
from urllib.parse import unquote, urlsplit

from repository_process import run_bounded


MAX_ROWS = 1024
MAX_CATALOG_SCAN = 65_536
MAX_GEMINI_PROFILES = 32
MAX_GEMINI_ENTRIES = 1024
MAX_FILES = 1024
MAX_TAIL = 64 * 1024
MAX_TOTAL_READ = 16 * 1024 * 1024
QUIET_SECONDS = 60
CONFIRMATION_FILE = 'owner-confirmed-idle.json'
MAX_CONFIRMATIONS = 64
MAX_CONFIRMATION_BYTES = 65_536
CANONICAL_INTERRUPTION_FILE = 'canonical-interruption-receipt.json'
MAX_CANONICAL_BYTES = 1_048_576
MAX_CANONICAL_TTL = 300
MAX_PROCESS_ROWS = 1024
MAX_PROCESS_CHARS = 32_768
MAX_PROCESS_BYTES = 1_048_576
REASONS = frozenset(('active-session', 'worker-active', 'worker-settling', 'activity-unavailable', 'activity-uncertain',
                     'activity-process-unavailable', 'activity-provider-unavailable', 'gemini-scope-unknown'))


class EvidenceError(Exception):
    pass


def _result(reason=None):
    return {'allow': reason is None, 'reason': reason}


def _path(value):
    if not isinstance(value, (str, Path)) or not str(value).strip():
        return None
    value = str(value)
    if value.startswith('\\\\?\\UNC\\'):
        value = '\\\\' + value[8:]
    elif value.startswith('\\\\?\\'):
        value = value[4:]
    if value.startswith('file:'):
        try:
            uri = urlsplit(value)
            if uri.scheme != 'file' or uri.query or uri.fragment:
                return None
            value = ('//' + uri.netloc if uri.netloc else '') + unquote(uri.path)
            if re.match(r'^/[A-Za-z]:/', value):
                value = value[1:]
        except ValueError:
            return None
    if '\x00' in value:
        return None
    if re.match(r'^[A-Za-z]:[\\/]', value) or value.startswith(('\\\\', '//')):
        return ntpath.normpath(value).replace('\\', '/').rstrip('/').casefold()
    if not os.path.isabs(value):
        return None
    return os.path.normcase(os.path.abspath(value)).replace('\\', '/').rstrip('/') or '/'


def _overlap(left, right):
    return left == right or left.startswith(right.rstrip('/') + '/') or right.startswith(left.rstrip('/') + '/')


def _scope(target, scopes):
    normalized = [_path(value) for value in scopes]
    if not normalized or any(value is None for value in normalized):
        return None
    return any(_overlap(target, value) for value in normalized)


def _safe_file(path, root):
    path, root = Path(path), Path(root)
    try:
        if not path.is_file() or _reparse(path) or not _inside(path, root):
            raise EvidenceError()
        # A linked provider directory could point outside the supported store.
        for parent in path.parents:
            if parent == root.parent:
                break
            if _reparse(parent):
                raise EvidenceError()
        return path
    except (OSError, ValueError):
        raise EvidenceError() from None


def _reparse(path):
    return path.is_symlink() or bool(getattr(path.lstat(), 'st_file_attributes', 0) & getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0x400))


def _inside(path, root):
    left, right = _path(path.resolve()), _path(root.resolve())
    return left is not None and right is not None and (left == right or left.startswith(right.rstrip('/') + '/'))


def _connection(path):
    try:
        conn = sqlite3.connect(Path(path).resolve().as_uri() + '?mode=ro', uri=True, timeout=1)
        conn.execute('PRAGMA query_only=ON')
        return conn
    except (OSError, sqlite3.Error):
        raise EvidenceError() from None


def _rows(path, table, columns, where='1=1', *, target=None, exclude_guardians=False):
    try:
        with closing(_connection(path)) as conn:
            known = {row[1] for row in conn.execute('PRAGMA table_info(' + table + ')')}
            if not set(columns).issubset(known):
                raise EvidenceError()
            if target is not None or exclude_guardians:
                normalized = _path(target) if target is not None else None
                if target is not None and (normalized is None or 'cwd' not in known):
                    raise EvidenceError()
                if exclude_guardians and not {'source', 'thread_source'}.issubset(known):
                    raise EvidenceError()
                deadline, examined = time.monotonic() + 2, [0]

                def relevant(value, source=None, thread_source=None):
                    examined[0] += 1
                    if examined[0] > MAX_CATALOG_SCAN or time.monotonic() > deadline:
                        raise EvidenceError()
                    if exclude_guardians and _guardian({'source': source, 'thread_source': thread_source}):
                        return False
                    if normalized is None:
                        return True
                    scope = _path(value)
                    # Unknown scopes remain relevant, so malformed metadata
                    # cannot turn a blocked repository into an idle one.
                    return scope is None or _overlap(normalized, scope)

                arguments = 'cwd,source,thread_source' if exclude_guardians else 'cwd'
                conn.create_function('workspace_scope', 3 if exclude_guardians else 1, relevant)
                conn.set_progress_handler(lambda: int(time.monotonic() > deadline), 1000)
                where = '(' + where + ') AND workspace_scope(' + arguments + ')'
            rows = conn.execute('SELECT ' + ','.join(columns) + ' FROM ' + table + ' WHERE ' + where + ' LIMIT ?', (MAX_ROWS + 1,)).fetchall()
            if len(rows) > MAX_ROWS:
                raise EvidenceError()
            return rows
    except sqlite3.Error:
        raise EvidenceError() from None


def _tail(path, root, budget):
    path = _safe_file(path, root)
    try:
        size = path.stat().st_size
        budget[0] += min(size, MAX_TAIL)
        if budget[0] > MAX_TOTAL_READ:
            raise EvidenceError()
        with path.open('rb') as stream:
            if size > MAX_TAIL:
                stream.seek(size - MAX_TAIL)
                stream.readline()  # The initial partial JSON line is not evidence.
            data = stream.read(MAX_TAIL + 1)
        if len(data) > MAX_TAIL or data and not data.endswith(b'\n'):
            raise EvidenceError()
        return data.decode('utf-8').splitlines()
    except (OSError, UnicodeError):
        raise EvidenceError() from None


def _json(line):
    try:
        row = json.loads(line)
        if not isinstance(row, dict):
            raise EvidenceError()
        return row
    except (ValueError, TypeError):
        raise EvidenceError() from None


def _history(root, identifiers):
    databases = list(root.glob('thread_history_*.sqlite'))
    versions = [(int(m.group(1)), path) for path in databases if (m := re.fullmatch(r'thread_history_(\d+)\.sqlite', path.name))]
    if not versions:
        return {}
    if len(databases) > 32:
        raise EvidenceError()
    path = _safe_file(max(versions)[1], root)
    result = {}
    try:
        with closing(_connection(path)) as conn:
            columns = {row[1] for row in conn.execute('PRAGMA table_info(thread_turns)')}
            required = {'thread_id', 'status', 'started_at', 'completed_at', 'rollout_ordinal', 'rollout_end_byte_offset', 'rollout_end_ordinal'}
            if not required.issubset(columns):
                raise EvidenceError()
            for offset in range(0, len(identifiers), 400):
                chunk = identifiers[offset:offset + 400]
                identity_columns = ',turn_id,root_turn_id' if {'turn_id', 'root_turn_id'}.issubset(columns) else ',NULL,NULL'
                sql = ('SELECT thread_id,status,started_at,completed_at,rollout_ordinal,rollout_end_byte_offset,rollout_end_ordinal' + identity_columns + ' FROM thread_turns t '
                       'WHERE thread_id IN (' + ','.join('?' for _ in chunk) + ') AND '
                       "(status='inProgress' OR rollout_ordinal=(SELECT MAX(rollout_ordinal) FROM thread_turns latest WHERE latest.thread_id=t.thread_id)) LIMIT ?")
                rows = conn.execute(sql, (*chunk, MAX_ROWS * 2 + 1)).fetchall()
                if len(rows) > MAX_ROWS * 2:
                    raise EvidenceError()
                candidates = {}
                for identifier, status, started, completed, ordinal, end, end_ordinal, turn_id, root_turn in rows:
                    if not isinstance(ordinal, int) or isinstance(ordinal, bool) or ordinal < 0:
                        raise EvidenceError()
                    candidates.setdefault(identifier, []).append(
                        {'status': status, 'started': started, 'completed': completed, 'ordinal': ordinal,
                         'end': end, 'endOrdinal': end_ordinal, 'covered': False,
                         'nextByte': None, 'nextOrdinal': None, 'turnId': turn_id, 'rootTurnId': root_turn})
                projections = {}
                projection = {row[1] for row in conn.execute('PRAGMA table_info(thread_history_projection_state)')}
                if {'thread_id', 'next_rollout_byte_offset', 'next_rollout_ordinal'}.issubset(projection):
                    rows = conn.execute('SELECT thread_id,next_rollout_byte_offset,next_rollout_ordinal FROM thread_history_projection_state WHERE thread_id IN (' + ','.join('?' for _ in chunk) + ') LIMIT ?', (*chunk, MAX_ROWS + 1)).fetchall()
                    if len(rows) > MAX_ROWS:
                        raise EvidenceError()
                    for identifier, next_byte, next_ordinal in rows:
                        if identifier in projections:
                            raise EvidenceError()
                        projections[identifier] = (next_byte, next_ordinal)
                for identifier, turns in candidates.items():
                    latest_ordinal = max(turn['ordinal'] for turn in turns)
                    latest = [turn for turn in turns if turn['ordinal'] == latest_ordinal]
                    if len(latest) != 1:
                        raise EvidenceError()
                    selected = latest[0]
                    next_byte, next_ordinal = projections.get(identifier, (None, None))
                    values = (next_byte, next_ordinal, selected['end'], selected['endOrdinal'])
                    if all(isinstance(value, int) and not isinstance(value, bool) and value >= 0 for value in values):
                        selected['covered'] = (selected['endOrdinal'] >= selected['ordinal']
                                               and next_byte >= selected['end'] and next_ordinal > selected['endOrdinal'])
                        selected.update(nextByte=next_byte, nextOrdinal=next_ordinal)
                    active = [turn for turn in turns if turn['status'] == 'inProgress']
                    # A later completed turn can supersede an orphaned earlier
                    # start only when the projection covers its terminal event.
                    # Missing coverage, inconsistent clocks and tied ordinals
                    # cannot dismiss unfinished work.
                    superseded = (selected['covered'] and _terminal(selected, datetime.now(timezone.utc).timestamp())
                                  and all(turn['ordinal'] < selected['ordinal']
                                          and _time(turn['started']) is not None
                                          and _time(turn['started']) <= _time(selected['started']) for turn in active))
                    if active and not superseded:
                        selected = max(active, key=lambda turn: turn['ordinal'])
                    result[identifier] = selected
    except sqlite3.Error:
        raise EvidenceError() from None
    return result


def _events(lines, state=None):
    turn = None
    for line in lines:
        if not line.strip():
            continue
        row = _json(line)
        if row.get('type') != 'event_msg':
            if state != 'working':
                state = None
            continue
        payload = row.get('payload')
        if not isinstance(payload, dict):
            raise EvidenceError()
        kind = payload.get('type')
        key = payload.get('root_turn_id') or payload.get('turn_id')
        if kind == 'task_started':
            state, turn = 'working', key
        elif kind in ('task_complete', 'turn_aborted'):
            if state == 'working' and turn and key and turn != key:
                continue
            state, turn = 'finished', key
        elif kind != 'token_count' and state != 'working':
            state = None
    return state


def _since(path, root, offset, budget):
    path = _safe_file(path, root)
    size = path.stat().st_size
    if not isinstance(offset, int) or isinstance(offset, bool) or not 0 <= offset <= size or size - offset > MAX_TAIL:
        raise EvidenceError()
    if offset == size:
        return []
    # The projection's next offset is the first unconsumed record. Do not read
    # a preceding terminal event and mistake that old event for new proof.
    budget[0] += size - offset
    if budget[0] > MAX_TOTAL_READ:
        raise EvidenceError()
    with path.open('rb') as stream:
        stream.seek(offset)
        data = stream.read(MAX_TAIL + 1)
    if len(data) > MAX_TAIL or data and not data.endswith(b'\n'):
        raise EvidenceError()
    try:
        return data.decode('utf-8').splitlines()
    except UnicodeError:
        raise EvidenceError() from None


def _catalog(root, target=None):
    databases = list(root.glob('state_*.sqlite'))
    if len(databases) > 32:
        raise EvidenceError()
    versions = [(int(m.group(1)), path) for path in databases if (m := re.fullmatch(r'state_(\d+)\.sqlite', path.name))]
    if not versions:
        raise EvidenceError()
    database = _safe_file(max(versions)[1], root)
    with closing(_connection(database)) as conn:
        columns = {row[1] for row in conn.execute('PRAGMA table_info(threads)')}
    modified = 'updated_at_ms' if 'updated_at_ms' in columns else 'updated_at' if 'updated_at' in columns else 'NULL'
    requested = ['id', 'cwd', 'rollout_path', 'archived']
    if modified != 'NULL':
        requested.append(modified)
    if {'source', 'thread_source'}.issubset(columns):
        requested.extend(('source', 'thread_source'))
    rows = _rows(database, 'threads', requested, 'archived=0', target=target,
                 exclude_guardians={'source', 'thread_source'}.issubset(columns))
    records = []
    for values in rows:
        row = dict(zip(requested, values))
        row['_modified'] = row.get(modified)
        records.append(row)
    return records


def _guardian(row):
    if row.get('thread_source') == 'guardian_review' and isinstance(row.get('source'), str):
        try:
            def unique(pairs):
                value = dict(pairs)
                if len(value) != len(pairs):
                    raise ValueError()
                return value
            return json.loads(row.get('source'), object_pairs_hook=unique) == {'subagent': {'other': 'guardian'}}
        except (ValueError, TypeError):
            pass
    return False


def _rollout(root, value):
    if not isinstance(value, str):
        raise EvidenceError()
    if value.startswith('\\\\?\\UNC\\'):
        value = '\\\\' + value[8:]
    elif value.startswith('\\\\?\\'):
        value = value[4:]
    path = Path(value)
    if not path.is_absolute():
        path = root / path
    if not any(_inside(path, root / directory) for directory in ('sessions', 'archived_sessions')):
        raise EvidenceError()
    for parent in (path, *path.parents):
        if parent == root.parent:
            break
        try:
            if _reparse(parent):
                raise EvidenceError()
        except FileNotFoundError:
            pass
    return path


def _terminal(row, now):
    if not row or row.get('status') not in ('completed', 'failed', 'interrupted'):
        return False
    completed, started = _time(row.get('completed')), _time(row.get('started'))
    return completed is not None and started is not None and started <= completed <= now


def _pin(identifier, modified, path, history):
    changed = _time(modified)
    turn = history.get('turnId') if history else None
    if changed is None or not isinstance(turn, str) or not turn or len(turn) > 256 or not history.get('covered'):
        return None
    fields = ('status', 'started', 'completed', 'ordinal', 'end', 'endOrdinal', 'nextByte', 'nextOrdinal', 'turnId', 'rootTurnId')
    fingerprint = hashlib.sha256(json.dumps({key: history.get(key) for key in fields}, sort_keys=True, separators=(',', ':')).encode('utf-8')).hexdigest()
    return {'threadId': identifier, 'catalogUpdatedAt': round(changed * 1000),
            'rolloutIdentity': hashlib.sha256(_path(path).encode('utf-8')).hexdigest(), 'terminalFingerprint': fingerprint}


def _confirmed_file(state, now):
    if state is None:
        return None
    path = Path(state) / CONFIRMATION_FILE
    try:
        if not path.exists() or path.stat().st_size > MAX_CONFIRMATION_BYTES:
            return None
        _safe_file(path, Path(state))
        with path.open('rb') as stream:
            data = stream.read(MAX_CONFIRMATION_BYTES + 1)
        if len(data) > MAX_CONFIRMATION_BYTES:
            return None
        record = json.loads(data.decode('utf-8'))
        if not isinstance(record, dict) or set(record) - {'version', 'confirmedAt', 'proposedAt', 'entries'} or type(record.get('version')) is not int or record['version'] != 1:
            return None
        at = record.get('confirmedAt')
        confirmed = datetime.fromisoformat(at.replace('Z', '+00:00')) if isinstance(at, str) else None
        if confirmed is None or confirmed.tzinfo is None or not 0 < confirmed.timestamp() <= now:
            return None
        if 'proposedAt' in record:
            if not isinstance(record['proposedAt'], str):
                return None
            proposed = datetime.fromisoformat(record['proposedAt'].replace('Z', '+00:00'))
            if proposed.tzinfo is None or not 0 < proposed.timestamp() <= confirmed.timestamp():
                return None
        entries = record.get('entries')
        if not isinstance(entries, list) or len(entries) > MAX_CONFIRMATIONS:
            return None
        indexed = {}
        keys = {'threadId', 'catalogUpdatedAt', 'rolloutIdentity', 'terminalFingerprint'}
        for row in entries:
            if not isinstance(row, dict) or set(row) != keys:
                return None
            identifier, catalog = row['threadId'], row['catalogUpdatedAt']
            if not isinstance(identifier, str) or not identifier or len(identifier) > 256 or identifier in indexed:
                return None
            if not isinstance(catalog, int) or isinstance(catalog, bool) or not 0 < catalog <= confirmed.timestamp() * 1000:
                return None
            if any(not isinstance(row[key], str) or not re.fullmatch(r'[0-9a-f]{64}', row[key]) for key in ('rolloutIdentity', 'terminalFingerprint')):
                return None
            indexed[identifier] = row
        return {'confirmed': confirmed.timestamp(), 'entries': indexed}
    except (EvidenceError, OSError, ValueError, TypeError, OverflowError, UnicodeError):
        return None


def _confirmed(record, pin, history):
    return bool(record and pin and record['entries'].get(pin['threadId']) == pin
                and record['confirmed'] >= _time(history['completed']))


def propose_idle_confirmations(thread_ids, profile=None):
    """Build private proposals only. This helper never confirms or writes them."""
    if not isinstance(thread_ids, (tuple, list)) or len(thread_ids) > MAX_CONFIRMATIONS or any(not isinstance(value, str) or not value or len(value) > 256 for value in thread_ids) or len(set(thread_ids)) != len(thread_ids):
        raise ValueError('Invalid thread selection')
    profile = Path(profile) if profile is not None else Path.home()
    root, now = profile / '.codex', datetime.now(timezone.utc)
    selected = set(thread_ids)
    rows = [row for row in _catalog(root) if row['id'] in selected and not _guardian(row)]
    history = _history(root, [row['id'] for row in rows])
    entries = []
    for row in rows:
        persisted = history.get(row['id'])
        if not _terminal(persisted, now.timestamp()) or now.timestamp() - _time(persisted['completed']) < QUIET_SECONDS:
            continue
        changed = _time(row['_modified'])
        if changed is None or changed > now.timestamp():
            continue
        path = _rollout(root, row['rollout_path'])
        if path.exists():
            continue
        pin = _pin(row['id'], row['_modified'], path, persisted)
        if pin:
            entries.append(pin)
    return {'version': 1, 'proposedAt': now.isoformat(), 'entries': sorted(entries, key=lambda row: row['threadId'])}


def _canonical_now():
    return datetime.now(timezone.utc).timestamp()


def _canonical_hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'),
                                     allow_nan=False).encode('utf-8')).hexdigest()


def _canonical_invalid(_value):
    raise EvidenceError()


def _canonical_observed(value):
    if isinstance(value, str):
        try:
            if datetime.fromisoformat(value.replace('Z', '+00:00')).tzinfo is None:
                raise EvidenceError()
        except ValueError:
            raise EvidenceError() from None
    return _time(value)


def _canonical_plain(path, *, file=False):
    path = Path(path)
    if not path.is_absolute():
        raise EvidenceError()
    for item in (path, *path.parents):
        info = item.lstat()
        if _reparse(item) or (item == path and file and
                (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1)):
            raise EvidenceError()
        if not (item == path and file) and not stat.S_ISDIR(info.st_mode):
            raise EvidenceError()
    return path


def _canonical_json(path):
    path = _canonical_plain(path, file=True)
    def unique(pairs):
        value = dict(pairs)
        if len(value) != len(pairs):
            raise EvidenceError()
        return value
    before = path.stat()
    if before.st_size > MAX_CANONICAL_BYTES:
        raise EvidenceError()
    with path.open('rb') as stream:
        opened_before = os.fstat(stream.fileno())
        raw = stream.read(MAX_CANONICAL_BYTES + 1)
        opened_after = os.fstat(stream.fileno())
    after = path.stat()
    identity = lambda info: (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns)
    full_identity = lambda info: (*identity(info), info.st_ctime_ns)
    # Windows Python 3.12 path stat keeps creation time in st_ctime, while
    # fstat exposes change time. Compare ctime only within the same API; retain
    # full before/after checks for both the opened file and its original path.
    if (len(raw) > MAX_CANONICAL_BYTES or identity(before) != identity(opened_before)
            or full_identity(opened_before) != full_identity(opened_after)
            or full_identity(before) != full_identity(after)):
        raise EvidenceError()
    return json.loads(raw.decode('utf-8-sig'), object_pairs_hook=unique,
                      parse_constant=_canonical_invalid), hashlib.sha256(raw).hexdigest()


def _canonical_envelope(path):
    """Project lifecycle metadata only; raw bytes are hashed, never retained.

    This is a trusted recorder boundary. JSON and its hashes are not proof of
    tool origin. The caller must supply genuine read_thread tool envelopes.
    """
    envelope, digest = _canonical_json(path)
    if (not isinstance(envelope, dict) or set(envelope) != {'tool', 'arguments', 'result'}
            or envelope['tool'] != 'mcp__codex_app__read_thread'):
        raise EvidenceError()
    args, result = envelope['arguments'], envelope['result']
    if not isinstance(args, dict) or set(args) != {'threadId', 'turnLimit', 'itemLimit',
            'maxOutputCharsPerItem', 'includeTurns', 'includeOutputs'}:
        raise EvidenceError()
    if (not isinstance(args['threadId'], str) or not 0 < len(args['threadId']) <= 256
            or any(type(args[name]) is not int or args[name] != expected for name, expected in
                   (('turnLimit', 1), ('itemLimit', 1), ('maxOutputCharsPerItem', 0)))
            or args['includeTurns'] is not True or args['includeOutputs'] is not False
            or not isinstance(result, dict) or result.get('isError') is not False
            or not isinstance(result.get('content'), list) or len(result['content']) != 1):
        raise EvidenceError()
    content = result['content'][0]
    if not isinstance(content, dict) or content.get('type') != 'text' or not isinstance(content.get('text'), str):
        raise EvidenceError()
    # Reuse the duplicate-key/nonfinite checks for the nested tool JSON.
    body = json.loads(content['text'], object_pairs_hook=_canonical_unique,
                      parse_constant=_canonical_invalid)
    if (not isinstance(body, dict) or type(body.get('schemaVersion')) is not int
            or body['schemaVersion'] != 1 or not isinstance(body.get('thread'), dict)
            or not isinstance(body.get('page'), dict) or not isinstance(body.get('turns'), list)
            or len(body['turns']) != 1):
        raise EvidenceError()
    thread, page, turn = body['thread'], body['page'], body['turns'][0]
    if (thread.get('id') != args['threadId'] or thread.get('kind') != 'codex'
            or thread.get('hostId') != 'local' or thread.get('status') != {'type': 'notLoaded'}
            or page.get('order') != 'newest_first' or type(page.get('limit')) is not int
            or page['limit'] != 1 or type(page.get('hasMore')) is not bool
            or not isinstance(turn, dict) or not {'id', 'status', 'startedAt', 'completedAt', 'error'}.issubset(turn)
            or not isinstance(turn.get('id'), str)
            or not 0 < len(turn['id']) <= 256 or turn.get('error') is not None
            or any(type(thread.get(name)) is not int for name in ('createdAt', 'updatedAt'))
            or type(turn['startedAt']) is not int
            or turn['completedAt'] is not None and type(turn['completedAt']) is not int):
        raise EvidenceError()
    projected = {'threadId': thread['id'], 'cwd': _path(thread.get('cwd')),
        'createdAt': _time(thread.get('createdAt')), 'updatedAt': _time(thread.get('updatedAt')),
        'turnId': turn['id'], 'status': turn.get('status'), 'startedAt': _time(turn.get('startedAt')),
        'completedAt': _time(turn.get('completedAt'))}
    if (projected['cwd'] is None or any(projected[name] is None for name in
            ('createdAt', 'updatedAt', 'startedAt')) or turn.get('completedAt') is not None
            and projected['completedAt'] is None):
        raise EvidenceError()
    return {'path': str(_canonical_plain(path, file=True)), 'sha256': digest, 'metadata': projected}


def _canonical_runtime_binding(state, target):
    """Verify the real installed runtime and this exact activity helper each time."""
    import workspace_migration_runtime as runtime
    target, state = _canonical_ordinary_target(target), _canonical_plain(state)
    witness, _digest = _canonical_json(state / 'workspace-runtime.json')
    try:
        binding = runtime._verify_witness(witness, target.parent, state)
    except runtime.RuntimeBlocked:
        raise EvidenceError() from None
    worker = _canonical_plain(witness.get('workerRoot', ''))
    helper = _canonical_plain(Path(__file__).absolute(), file=True)
    if _path(helper) != _path(worker / 'workspace_activity.py'):
        raise EvidenceError()
    raw = helper.read_bytes()
    expected = witness.get('files', {}).get('companion/worker/workspace_activity.py')
    actual = {'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw)}
    if expected != actual:
        raise EvidenceError()
    return {'root': _path(target.parent), 'state': _path(state), 'target': _path(target),
            'workerRoot': _path(worker), 'helper': actual, 'runtime': binding}


def _canonical_ordinary_target(target):
    # Initial consumer is an explicit ordinary structural primary only. Keep
    # this check outside the runtime boundary that offline fixtures replace.
    target = _canonical_plain(target)
    git = _canonical_plain(target / '.git')
    if os.path.lexists(git / 'worktrees') or os.path.lexists(git / 'commondir'):
        raise EvidenceError()
    return target


def _canonical_history(root, identifiers):
    """Pin the exact relevant raw rows, including duplicate projection rows."""
    databases = list(root.glob('thread_history_*.sqlite'))
    versions = [(int(match.group(1)), path) for path in databases
                if (match := re.fullmatch(r'thread_history_(\d+)\.sqlite', path.name))]
    if not versions or len(databases) > 32:
        raise EvidenceError()
    database = _safe_file(max(versions)[1], root)
    result = {}
    with closing(_connection(database)) as conn:
        conn.execute('BEGIN')
        fields = ('status', 'started_at', 'completed_at', 'rollout_ordinal', 'rollout_end_byte_offset',
                  'rollout_end_ordinal', 'turn_id', 'root_turn_id')
        for identifier in identifiers:
            anchor = result[identifiers[0]]['latest']['root_turn_id'] if identifier != identifiers[0] else None
            turns = conn.execute('SELECT ' + ','.join(fields) + ' FROM thread_turns t WHERE thread_id=? AND '
                "(status='inProgress' OR rollout_ordinal=(SELECT MAX(rollout_ordinal) FROM thread_turns WHERE thread_id=?) OR turn_id=?) "
                'ORDER BY rollout_ordinal,status,turn_id LIMIT ?', (identifier, identifier, anchor, MAX_ROWS + 1)).fetchall()
            projections = conn.execute('SELECT next_rollout_byte_offset,next_rollout_ordinal '
                'FROM thread_history_projection_state WHERE thread_id=? LIMIT 3', (identifier,)).fetchall()
            if (not turns or len(turns) > MAX_ROWS or len(projections) != 1
                    or any(type(value) is not int or value < 0 for value in projections[0])):
                raise EvidenceError()
            if any(type(row[3]) is not int or row[3] < 0 for row in turns):
                raise EvidenceError()
            latest = [row for row in turns if row[3] == max(item[3] for item in turns)]
            if len(latest) != 1:
                raise EvidenceError()
            result[identifier] = {'database': str(database), 'turns': [list(row) for row in turns],
                'projection': list(projections[0]), 'latest': dict(zip(fields, latest[0]))}
    return result


def _canonical_pair(profile, target, child, parent, observed):
    root = _canonical_plain(Path(profile) / '.codex')
    identifiers = (child['threadId'], parent['threadId'])
    if identifiers[0] == identifiers[1]:
        raise EvidenceError()
    rows = [row for row in _catalog(root, target=target) if row['id'] in identifiers]
    if len(rows) != 2 or {row['id'] for row in rows} != set(identifiers):
        raise EvidenceError()
    catalog = {row['id']: row for row in rows}
    if (catalog[identifiers[0]].get('thread_source') != 'subagent'
            or not isinstance(catalog[identifiers[0]].get('source'), str)):
        raise EvidenceError()
    try:
        source = json.loads(catalog[identifiers[0]].get('source', '{}'), object_pairs_hook=_canonical_unique)
    except (ValueError, TypeError):
        raise EvidenceError() from None
    if (not isinstance(source, dict) or set(source) != {'subagent'}
            or not isinstance(source['subagent'], dict) or set(source['subagent']) != {'thread_spawn'}):
        raise EvidenceError()
    spawn = source['subagent']['thread_spawn']
    if (not isinstance(spawn, dict) or set(spawn) != {'parent_thread_id', 'depth',
                'agent_path', 'agent_nickname', 'agent_role'} or spawn['parent_thread_id'] != identifiers[1]
            or type(spawn['depth']) is not int or spawn['depth'] != 1
            or not isinstance(spawn['agent_path'], str) or re.fullmatch(r'/root/[A-Za-z0-9_-]{1,128}', spawn['agent_path']) is None
            or not isinstance(spawn['agent_nickname'], str) or not 0 < len(spawn['agent_nickname']) <= 256
            or spawn['agent_role'] is not None
            or catalog[identifiers[1]].get('thread_source') != 'user'):
        raise EvidenceError()
    histories = _canonical_history(root, identifiers)
    for metadata in (child, parent):
        row, history = catalog[metadata['threadId']], histories[metadata['threadId']]
        latest = history['latest']
        if (_path(row['cwd']) != metadata['cwd'] or not _scope(target, [row['cwd']])
                # read_thread exposes updatedAt at whole-second precision.
                # Keep the unrounded local value in the pair fingerprint.
                or _time(row['_modified']) is None or math.floor(_time(row['_modified'])) != metadata['updatedAt']
                or _time(row['_modified']) > observed
                or latest['turn_id'] != metadata['turnId']
                or not isinstance(latest['root_turn_id'], str) or not 0 < len(latest['root_turn_id']) <= 256
                or _time(latest['started_at']) != metadata['startedAt']
                or not metadata['createdAt'] <= metadata['startedAt'] <= metadata['updatedAt'] <= observed):
            raise EvidenceError()
    child_history, parent_history = (histories[key] for key in identifiers)
    latest_child, latest_parent = child_history['latest'], parent_history['latest']
    if (child['status'] != 'interrupted' or child['completedAt'] is not None
            or latest_child['status'] != 'inProgress' or latest_child['completed_at'] is not None
            or len(child_history['turns']) != 1 or parent['status'] != 'completed'
            or latest_parent['status'] != 'completed' or parent['completedAt'] is None
            or _time(latest_parent['completed_at']) != parent['completedAt']
            or not child['updatedAt'] < parent['startedAt'] <= parent['completedAt'] <= observed - QUIET_SECONDS
            or latest_parent['root_turn_id'] != parent['turnId']
            or parent['updatedAt'] > parent['completedAt'] + 1):
        raise EvidenceError()
    # A stale parent start can be superseded only by the baseline's existing
    # projection, ordering and clock rules. Canonical metadata adds no shortcut.
    baseline_parent = _history(root, [identifiers[1]]).get(identifiers[1])
    raw_fields = {'status': 'status', 'started': 'started_at', 'completed': 'completed_at',
        'ordinal': 'rollout_ordinal', 'end': 'rollout_end_byte_offset', 'endOrdinal': 'rollout_end_ordinal',
        'turnId': 'turn_id', 'rootTurnId': 'root_turn_id'}
    if (not _terminal(baseline_parent, observed) or not baseline_parent['covered']
            or baseline_parent['status'] != 'completed' or baseline_parent['turnId'] != parent['turnId']
            or any(baseline_parent[key] != latest_parent[field] for key, field in raw_fields.items())
            or [baseline_parent['nextByte'], baseline_parent['nextOrdinal']] != parent_history['projection']):
        raise EvidenceError()
    anchor = [row for row in parent_history['turns'] if row[6] == latest_child['root_turn_id']]
    if (latest_child['root_turn_id'] == child['turnId'] or len(anchor) != 1
            or anchor[0][7] != latest_child['root_turn_id']
            or anchor[0][0] not in ('inProgress', 'completed', 'failed', 'interrupted')
            or _time(anchor[0][1]) is None or _time(anchor[0][1]) > child['startedAt']
            or anchor[0][3] >= latest_parent['rollout_ordinal']
            or anchor[0][0] == 'inProgress' and anchor[0][2] is not None
            or anchor[0][0] != 'inProgress' and (_time(anchor[0][2]) is None
                or not _time(anchor[0][1]) <= _time(anchor[0][2]) <= parent['startedAt'])):
        raise EvidenceError()
    end, end_ordinal = latest_parent['rollout_end_byte_offset'], latest_parent['rollout_end_ordinal']
    next_byte, next_ordinal = parent_history['projection']
    if (any(type(value) is not int or value < 0 for value in (end, end_ordinal))
            or end_ordinal < latest_parent['rollout_ordinal'] or next_byte < end or next_ordinal <= end_ordinal):
        raise EvidenceError()
    child_path = _rollout(root, catalog[identifiers[0]]['rollout_path'])
    if os.path.lexists(child_path):
        raise EvidenceError()
    parent_path = _rollout(root, catalog[identifiers[1]]['rollout_path'])
    parent_rollout = None
    if os.path.lexists(parent_path):
        _safe_file(parent_path, root)
        info = parent_path.stat()
        if info.st_size != next_byte:
            raise EvidenceError()
        parent_rollout = [info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns]
    return {'profile': _path(Path(profile)), 'target': target,
            'catalog': [catalog[key] for key in identifiers], 'history': histories,
            'parentRollout': parent_rollout, 'childRollout': _path(child_path),
            'parentRolloutPath': _path(parent_path)}


def _canonical_unique(pairs):
    value = dict(pairs)
    if len(value) != len(pairs):
        raise EvidenceError()
    return value


def record_canonical_interruption(profile, target, state, child_envelope, parent_envelope, *,
                                  observed_at, ttl_seconds=MAX_CANONICAL_TTL):
    """Explicitly import two genuine tool envelopes into one short-lived receipt.

    No provider database, rollout or status is changed. observed_at is the
    original tool observation time, never inferred from import time. The
    metadata-only receipt is a local trusted-recorder attestation, not a JSON
    signature. No automatic recording or renewal is performed.
    """
    observed, now = _canonical_observed(observed_at), _canonical_now()
    if (type(ttl_seconds) is not int or not 1 <= ttl_seconds <= MAX_CANONICAL_TTL
            or observed is None or not 0 <= now - observed < ttl_seconds):
        raise EvidenceError()
    state, target_path = _canonical_plain(state), _canonical_ordinary_target(target)
    target = _path(target_path)
    child, parent = _canonical_envelope(child_envelope), _canonical_envelope(parent_envelope)
    pair = _canonical_pair(profile, target, child['metadata'], parent['metadata'], observed)
    binding = _canonical_runtime_binding(state, target_path)
    record = {'version': 1, 'scope': 'ordinary-primary', 'observedAt': observed,
        'expiresAt': observed + ttl_seconds, 'ttlSeconds': ttl_seconds,
        'child': child, 'parent': parent, 'pairFingerprint': _canonical_hash(pair),
        'binding': binding}
    # Repeat all external evidence before publishing. No stale receipt is extended.
    if (_canonical_envelope(child_envelope) != child or _canonical_envelope(parent_envelope) != parent
            or _canonical_hash(_canonical_pair(profile, target, child['metadata'], parent['metadata'], observed)) != record['pairFingerprint']
            or _canonical_runtime_binding(state, target_path) != binding
            or not 0 <= _canonical_now() - observed < ttl_seconds):
        raise EvidenceError()
    destination = state / CANONICAL_INTERRUPTION_FILE
    if os.path.lexists(destination):
        _canonical_plain(destination, file=True)
    import tempfile
    descriptor, temporary = tempfile.mkstemp(prefix='.canonical-interruption-', suffix='.tmp', dir=state)
    try:
        with os.fdopen(descriptor, 'w', encoding='utf-8') as stream:
            json.dump(record, stream, sort_keys=True, allow_nan=False)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, destination)
    finally:
        Path(temporary).unlink(missing_ok=True)
    return {'path': str(destination), 'observedAt': observed, 'expiresAt': observed + ttl_seconds}


def _canonical_receipt(profile, target, state, scope):
    if scope != 'ordinary-primary' or state is None:
        return None
    try:
        record, _digest = _canonical_json(Path(state) / CANONICAL_INTERRUPTION_FILE)
        if (not isinstance(record, dict) or set(record) != {'version', 'scope', 'observedAt', 'expiresAt',
                'ttlSeconds', 'child', 'parent', 'pairFingerprint', 'binding'}
                or type(record['version']) is not int or record['version'] != 1
                or record['scope'] != 'ordinary-primary' or type(record['ttlSeconds']) is not int
                or not 1 <= record['ttlSeconds'] <= MAX_CANONICAL_TTL):
            raise EvidenceError()
        observed, now = _time(record['observedAt']), _canonical_now()
        if (observed is None or not 0 <= now - observed < record['ttlSeconds']
                or record['expiresAt'] != observed + record['ttlSeconds']):
            raise EvidenceError()
        child = _canonical_envelope(record['child']['path'])
        parent = _canonical_envelope(record['parent']['path'])
        if (child != record['child'] or parent != record['parent']
                or _canonical_runtime_binding(state, _canonical_ordinary_target(Path(target))) != record['binding']
                or _canonical_hash(_canonical_pair(profile, target, child['metadata'], parent['metadata'], observed)) != record['pairFingerprint']):
            raise EvidenceError()
        if not 0 <= _canonical_now() - observed < record['ttlSeconds']:
            raise EvidenceError()
        return record
    except (EvidenceError, OSError, ValueError, TypeError, KeyError, AttributeError, ImportError,
            RecursionError, sqlite3.Error):
        return None


def canonical_interruption_deadline(profile, target, state, *, scope='ordinary-primary'):
    """Return freshly validated expiry metadata, never a lease or renewal.

    An ordinary mover must separately budget admission before expiresAt and
    recheck activity at every existing gate. Expiry during a transaction can
    block that transaction; this helper never extends the evidence lifetime.
    """
    record = _canonical_receipt(profile, _path(target), state, scope)
    remaining = record['expiresAt'] - _canonical_now() if record else 0
    if remaining <= 0:
        return None
    return {'scope': record['scope'], 'observedAt': record['observedAt'],
            'expiresAt': record['expiresAt'], 'remainingSeconds': remaining,
            'receiptFingerprint': _canonical_hash(record)}


def _canonical_interruptions(profile, target, state, scope):
    record = _canonical_receipt(profile, target, state, scope)
    return frozenset((record['child']['metadata']['threadId'],)) if record else frozenset()


def _codex(profile, target, budget, state=None, *, canonical_scope=None):
    root = profile / '.codex'
    if not root.exists():
        return None
    relevant_rows = []
    for row in _catalog(root, target=target):
        # Exclude only the exact read-only internal approval role.
        if _guardian(row):
            continue
        identifier, cwd, rollout = row['id'], row['cwd'], row['rollout_path']
        relevant = _scope(target, [cwd])
        if relevant is False:
            continue
        if relevant is None:
            return 'activity-uncertain'
        if not isinstance(identifier, str) or not identifier or len(identifier) > 256:
            raise EvidenceError()
        relevant_rows.append((identifier, rollout, row['_modified']))
    history = _history(root, [row[0] for row in relevant_rows])
    interruptions = _canonical_interruptions(profile, target, state, canonical_scope)
    if any(row['status'] == 'inProgress' and identifier not in interruptions for identifier, row in history.items()):
        return 'active-session'
    confirmations = _confirmed_file(state, datetime.now(timezone.utc).timestamp())
    for identifier, rollout, modified in relevant_rows:
        if identifier in interruptions:
            continue
        persisted = history.get(identifier)
        if persisted and persisted['status'] == 'inProgress':
            return 'active-session'
        terminal = _terminal(persisted, datetime.now(timezone.utc).timestamp())
        completed = _time(persisted['completed']) if terminal else None
        started = _time(persisted['started']) if terminal else None
        changed = _time(modified)
        now = datetime.now(timezone.utc).timestamp()
        if persisted and not terminal:
            return 'activity-uncertain'
        path = _rollout(root, rollout)
        if not path.exists():
            pin = _pin(identifier, modified, path, persisted) if terminal else None
            allowed = bool(terminal and changed is not None and changed <= now and (changed <= completed + 1 or _confirmed(confirmations, pin, persisted)))
            if terminal and persisted['covered'] and allowed and now - completed >= QUIET_SECONDS:
                continue
            return 'activity-uncertain'
        if terminal and persisted['covered'] and isinstance(persisted['end'], int):
            _safe_file(path, root)
            if path.stat().st_size == persisted['nextByte']:
                state = 'finished'
            else:
                state = _events(_since(path, root, persisted['nextByte'], budget))
        else:
            state = _events(_tail(path, root, budget))
        if state == 'working':
            return 'active-session'
        if state != 'finished':
            return 'activity-uncertain'
    return None


def _time(value):
    try:
        if isinstance(value, bool):
            return None
        if isinstance(value, str) and not value.replace('.', '', 1).isdigit():
            return datetime.fromisoformat(value.replace('Z', '+00:00')).astimezone(timezone.utc).timestamp()
        value = float(value)
        if not math.isfinite(value):
            return None
        for _ in range(4):
            if value <= 100_000_000_000:
                break
            value /= 1000
        return value if 0 < value <= 100_000_000_000 else None
    except (ValueError, TypeError, OverflowError):
        return None


def _gemini_profiles(profile):
    marker = profile / '.gemini'
    try:
        info = marker.lstat()
    except FileNotFoundError:
        return []
    if not stat.S_ISDIR(info.st_mode) or _reparse(marker):
        raise EvidenceError()
    roots = []
    with os.scandir(marker) as entries:
        for index, entry in enumerate(entries):
            if index >= MAX_GEMINI_ENTRIES:
                raise EvidenceError()
            name = entry.name.casefold()
            if name != 'antigravity' and not name.startswith('antigravity-worker'):
                continue
            root = Path(entry.path)
            info = root.lstat()
            if _reparse(root):
                raise EvidenceError()
            if not stat.S_ISDIR(info.st_mode):
                if name == 'antigravity' or not stat.S_ISREG(info.st_mode):
                    raise EvidenceError()
                continue
            roots.append(root)
            if len(roots) > MAX_GEMINI_PROFILES:
                raise EvidenceError()
    if not roots:
        raise EvidenceError()
    return sorted(roots, key=lambda root: (root.name.casefold() != 'antigravity', root.name.casefold()))


def _gemini_rows(database, now, scan):
    columns = ('workspace_uris', 'status', 'not_fully_idle', 'killed', 'last_modified_time')
    try:
        with closing(_connection(database)) as conn:
            conn.set_progress_handler(lambda: int(time.monotonic() > scan['deadline']), 1000)
            known = {row[1] for row in conn.execute('PRAGMA table_info(conversation_summaries)')}
            if not set(columns).issubset(known):
                raise EvidenceError()

            def unfinished(status, busy, killed, modified):
                scan['examined'] += 1
                if scan['examined'] > MAX_CATALOG_SCAN or time.monotonic() > scan['deadline']:
                    raise EvidenceError()
                if killed in (1, True):
                    return False
                at = _time(modified)
                return not (status == 'CASCADE_RUN_STATUS_IDLE' and busy in (0, False)
                            and killed in (0, False) and at is not None and now - at >= QUIET_SECONDS)

            # Filter durable idle history before the unfinished-evidence cap.
            # The predicate still counts every inspected row against one shared
            # scan/time budget across all installed Gemini profiles.
            conn.create_function('gemini_unfinished', 4, unfinished)
            rows = conn.execute('SELECT ' + ','.join(columns) + ' FROM conversation_summaries '
                                'WHERE gemini_unfinished(status,not_fully_idle,killed,last_modified_time) LIMIT ?',
                                (MAX_ROWS - scan['matched'] + 1,)).fetchall()
            scan['matched'] += len(rows)
            if scan['matched'] > MAX_ROWS or time.monotonic() > scan['deadline']:
                raise EvidenceError()
            return rows
    except sqlite3.Error:
        raise EvidenceError() from None


def _gemini(profile, target, _budget):
    roots = _gemini_profiles(profile)
    now = datetime.now(timezone.utc).timestamp()
    scan = {'deadline': time.monotonic() + 2, 'examined': 0, 'matched': 0}
    worker_reason = None
    for root in roots:
        database = _safe_file(root / 'conversation_summaries.db', root)
        worker = root.name.casefold() != 'antigravity'
        for workspaces, status, busy, killed, modified in _gemini_rows(database, now, scan):
            # A headless worker's workspace URIs may describe its launch
            # context rather than the folder an errand is using. They cannot
            # exclude any target from unfinished worker activity.
            if worker:
                at = _time(modified)
                if (busy not in (0, 1, False, True) or killed not in (0, False)
                        or at is None or at > now
                        or status not in ('CASCADE_RUN_STATUS_IDLE', 'CASCADE_RUN_STATUS_RUNNING')):
                    return 'activity-uncertain'
                if status == 'CASCADE_RUN_STATUS_RUNNING' or busy:
                    worker_reason = 'worker-active'
                elif now - at < QUIET_SECONDS:
                    worker_reason = worker_reason or 'worker-settling'
                else:
                    return 'activity-uncertain'
                continue
            try:
                scopes = json.loads(workspaces) if isinstance(workspaces, str) else workspaces
            except ValueError:
                scopes = None
            if isinstance(scopes, str):
                scopes = [scopes]
            relevant = _scope(target, scopes) if isinstance(scopes, list) else None
            if relevant is False:
                continue
            at = _time(modified)
            if (busy not in (0, 1, False, True) or killed not in (0, False)
                    or at is None or at > now
                    or status not in ('CASCADE_RUN_STATUS_IDLE', 'CASCADE_RUN_STATUS_RUNNING')):
                return 'activity-uncertain'
            # Missing scope cannot exclude an active conversation from any
            # folder. Explain that protection separately from malformed or
            # incomplete lifecycle evidence, without inferring an idle state.
            if relevant is None:
                return 'gemini-scope-unknown' if status == 'CASCADE_RUN_STATUS_RUNNING' or busy else 'activity-uncertain'
            if status == 'CASCADE_RUN_STATUS_RUNNING' or busy:
                return 'active-session'
            # Remaining valid idle rows are recent; only the SQL predicate
            # can establish their durable quiet state.
            return 'activity-uncertain'
    return worker_reason


def _files(root, pattern):
    files, pending, examined = [], [root], 0
    import fnmatch
    while pending:
        directory = pending.pop()
        with os.scandir(directory) as entries:
            for entry in entries:
                examined += 1
                if examined > MAX_FILES * 4 or _reparse(Path(entry.path)):
                    raise EvidenceError()
                path = Path(entry.path)
                if entry.is_dir(follow_symlinks=False):
                    pending.append(path)
                elif entry.is_file(follow_symlinks=False) and fnmatch.fnmatch(entry.name, pattern):
                    files.append(path)
                    if len(files) > MAX_FILES:
                        raise EvidenceError()
    return files


def _claude(profile, target, budget):
    desktop = profile / 'AppData' / 'Roaming' / 'Claude'
    sessions = desktop / 'claude-code-sessions'
    cli = profile / '.claude'
    if not desktop.exists() and not cli.exists():
        return None
    supported = False
    if sessions.is_dir():
        supported = True
        for path in _files(sessions, 'local_*.json'):
            _safe_file(path, sessions)
            if path.stat().st_size > 1_048_576:
                raise EvidenceError()
            budget[0] += path.stat().st_size
            if budget[0] > MAX_TOTAL_READ:
                raise EvidenceError()
            row = _json(path.read_text(encoding='utf-8'))
            if row.get('isArchived') is True:
                continue
            relevant = _scope(target, [row.get('cwd')])
            if relevant is False:
                continue
            # Desktop metadata has no durable terminal-turn field. Age is not
            # proof of inactivity, so an unarchived matching record stays blocked.
            return 'activity-uncertain'
    projects = cli / 'projects'
    if projects.is_dir():
        supported = True
        for path in _files(projects, '*.jsonl'):
            lines = _tail(path, projects, budget)
            cwd, terminal, seen = None, False, False
            for line in lines:
                if not line.strip():
                    continue
                row = _json(line)
                cwd = row.get('cwd') or cwd
                if row.get('type') == 'user':
                    terminal, seen = False, True
                elif row.get('type') == 'assistant':
                    message = row.get('message')
                    terminal = isinstance(message, dict) and message.get('stop_reason') in ('end_turn', 'stop_sequence')
                    seen = True
            relevant = _scope(target, [cwd])
            if relevant is False:
                continue
            if relevant is None or not seen or not terminal:
                return 'activity-uncertain'
            if datetime.now(timezone.utc).timestamp() - path.stat().st_mtime < QUIET_SECONDS:
                return 'activity-uncertain'
    if not supported:
        raise EvidenceError()
    return None


def _windows_argv(line):
    if os.name != 'nt' or not isinstance(line, str) or not line.strip() or '\0' in line or len(line) > MAX_PROCESS_CHARS:
        raise EvidenceError()
    import ctypes
    from ctypes import wintypes
    shell = ctypes.WinDLL('shell32', use_last_error=True)
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    parse = shell.CommandLineToArgvW
    parse.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_int)]
    parse.restype = ctypes.POINTER(wintypes.LPWSTR)
    free = kernel.LocalFree
    free.argtypes = [wintypes.HLOCAL]
    free.restype = wintypes.HLOCAL
    count = ctypes.c_int()
    pointer = parse(line, ctypes.byref(count))
    if not pointer:
        raise EvidenceError()
    try:
        if not 1 <= count.value <= 4096:
            raise EvidenceError()
        return [pointer[index] for index in range(count.value)]
    finally:
        free(ctypes.cast(pointer, wintypes.HLOCAL))


def _processes_reason(rows):
    if not isinstance(rows, list) or len(rows) > MAX_PROCESS_ROWS:
        raise EvidenceError()
    unknown, cli = False, False
    known = {'node.exe', 'bun.exe', 'codex.exe', 'gemini.exe', 'claude.exe'}
    script = re.compile(r'(?:^|[\\/])(?:@google[\\/]gemini-cli|@anthropic-ai[\\/]claude-code)[\\/].*\.(?:js|mjs|cjs)$', re.I)
    for row in rows:
        if not isinstance(row, dict) or set(row) != {'Name', 'CommandLine', 'ExecutablePath'}:
            raise EvidenceError()
        name, line, executable = row['Name'], row['CommandLine'], row['ExecutablePath']
        if not isinstance(name, str) or name.casefold() not in known:
            raise EvidenceError()
        for value in (line, executable):
            if value is not None and (not isinstance(value, str) or '\0' in value or len(value) > MAX_PROCESS_CHARS):
                raise EvidenceError()
        name = name.casefold()
        if name == 'codex.exe':
            if not line:
                unknown = True
                continue
            tokens, index = _windows_argv(line), 1
            while index < len(tokens):
                if tokens[index] in ('-c', '--config'):
                    if index + 1 >= len(tokens):
                        unknown = True
                        break
                    index += 2
                elif tokens[index].startswith('--config='):
                    index += 1
                else:
                    break
            if index >= len(tokens) or tokens[index].startswith('-'):
                unknown = True
            elif tokens[index] not in ('app-server', 'mcp-server', 'exec-server'):
                cli = True
        elif name == 'gemini.exe':
            if not line:
                unknown = True
            else:
                cli = True
        elif name == 'claude.exe':
            if not executable or not line:
                unknown = True
            elif re.search(r'[\\/](?:\.local[\\/]bin|@anthropic-ai[\\/]claude-code)[\\/]', executable, re.I):
                cli = True
        elif line:
            # Inspect initial script arguments only, never later prompt text.
            tokens = _windows_argv(line)
            for token in tokens[1:8]:
                if script.search(token):
                    cli = True
                    break
                if not token.startswith('-'):
                    break
        else:
            unknown = True
    return 'activity-uncertain' if cli else 'activity-process-unavailable' if unknown else None


def _cli_processes():
    if os.name != 'nt':
        return 'activity-process-unavailable'
    # CIM returns metadata only. Parse arguments in this process, avoiding a
    # fresh C# compiler invocation on every unattended safety check.
    script = r'''
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
try {
  $rows=@(Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='bun.exe' OR Name='codex.exe' OR Name='gemini.exe' OR Name='claude.exe'" -OperationTimeoutSec 3 | Select-Object Name,CommandLine,ExecutablePath)
  ConvertTo-Json -InputObject $rows -Compress -Depth 3
} catch { 'null' }
'''
    try:
        result = run_bounded(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', script],
                             timeout=15, max_output=MAX_PROCESS_BYTES)
        if result is None or result.returncode != 0 or not isinstance(result.stdout, str) or len(result.stdout.encode('utf-8')) > MAX_PROCESS_BYTES:
            return 'activity-process-unavailable'
        return _processes_reason(json.loads(result.stdout))
    except (EvidenceError, OSError, ValueError, TypeError, UnicodeError, RecursionError, subprocess.TimeoutExpired):
        return 'activity-process-unavailable'


def probe(path, profile=None, *, state=None, canonical_scope=None):
    """Return a small allow/blocked result, with no captured content or paths."""
    target = _path(path)
    if target is None:
        return _result('activity-uncertain')
    profile = Path(profile) if profile is not None else Path.home()
    try:
        if not profile.is_dir():
            return _result('activity-unavailable')
        budget = [0]
        for provider in (_codex, _gemini, _claude):
            try:
                if provider is _codex:
                    reason = (provider(profile, target, budget, state) if canonical_scope is None else
                              provider(profile, target, budget, state, canonical_scope=canonical_scope))
                else:
                    reason = provider(profile, target, budget)
            except (EvidenceError, OSError, ValueError, TypeError, sqlite3.Error):
                return _result('activity-provider-unavailable')
            if reason:
                return _result('activity-provider-unavailable' if reason == 'activity-unavailable' else reason)
        reason = _cli_processes()
        if reason:
            return _result(reason)
    except (EvidenceError, OSError, ValueError, TypeError, sqlite3.Error):
        return _result('activity-unavailable')
    return _result()
