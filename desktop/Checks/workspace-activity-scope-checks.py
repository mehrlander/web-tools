"""Keep repository activity bounded without unrelated catalog overflow."""
from pathlib import Path
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
import hashlib
import sqlite3
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import workspace_activity as activity
import repository_sync as sync


class ActivityScopeChecks(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='workspace-scope-')
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.database = self.root / 'state_1.sqlite'
        with closing(sqlite3.connect(self.database)) as connection:
            with connection:
                connection.execute('CREATE TABLE threads (id TEXT, cwd TEXT, rollout_path TEXT, archived INTEGER)')

    def add(self, rows):
        with closing(sqlite3.connect(self.database)) as connection:
            with connection:
                connection.executemany('INSERT INTO threads VALUES (?, ?, ?, ?)', rows)

    def test_unrelated_rows_do_not_exhaust_relevant_evidence_limit(self):
        self.add([(str(index), '/workspace/other', '/unused', 0) for index in range(activity.MAX_ROWS + 20)])
        self.add([('selected', '/workspace/project', '/unused', 0)])
        rows = activity._catalog(self.root, target='/workspace/project')
        self.assertEqual([row['id'] for row in rows], ['selected'])

    def test_ancestor_descendant_and_unknown_scopes_remain_relevant(self):
        self.add([('ancestor', '/workspace', '/unused', 0),
                  ('child', '/workspace/project/task', '/unused', 0),
                  ('unknown', None, '/unused', 0),
                  ('sibling', '/workspace/project-other', '/unused', 0)])
        rows = activity._catalog(self.root, target='/workspace/project')
        self.assertEqual({row['id'] for row in rows}, {'ancestor', 'child', 'unknown'})

    def test_relevant_overflow_still_blocks(self):
        self.add([(str(index), '/workspace/project', '/unused', 0) for index in range(activity.MAX_ROWS + 1)])
        with self.assertRaises(activity.EvidenceError):
            activity._catalog(self.root, target='/workspace/project')

    def test_windows_uri_paths_match_without_prefix_collision(self):
        self.add([('uri', 'file:///C:/workspace/project', '/unused', 0),
                  ('native', 'c:\\workspace\\project\\task', '/unused', 0),
                  ('sibling', 'C:/workspace/project-other', '/unused', 0)])
        rows = activity._catalog(self.root, target='C:/workspace/project')
        self.assertEqual({row['id'] for row in rows}, {'uri', 'native'})


class CodexLifecycleChecks(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='workspace-codex-lifecycle-')
        self.addCleanup(self.temporary.cleanup)
        self.profile = Path(self.temporary.name)
        self.root = self.profile / '.codex'
        self.root.mkdir()
        self.target = self.profile / 'project'
        self.target.mkdir()
        self.catalog = self.root / 'state_1.sqlite'
        self.history = self.root / 'thread_history_1.sqlite'
        self.rollout = self.root / 'sessions' / 'thread.jsonl'
        self.rollout.parent.mkdir()
        self.rollout.write_text(json.dumps({'type': 'event_msg', 'payload': {'type': 'task_complete', 'turn_id': 'later'}}) + '\n', encoding='utf-8')
        self.end = self.rollout.stat().st_size
        with closing(sqlite3.connect(self.catalog)) as conn, conn:
            conn.execute('CREATE TABLE threads(id TEXT,cwd TEXT,rollout_path TEXT,archived INTEGER,source TEXT,thread_source TEXT,updated_at INTEGER)')
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('CREATE TABLE thread_turns(thread_id TEXT,status TEXT,started_at INTEGER,completed_at INTEGER,rollout_ordinal INTEGER,rollout_end_byte_offset INTEGER,rollout_end_ordinal INTEGER,turn_id TEXT,root_turn_id TEXT)')
            conn.execute('CREATE TABLE thread_history_projection_state(thread_id TEXT,next_rollout_byte_offset INTEGER,next_rollout_ordinal INTEGER)')
        self.add_catalog('selected')

    def add_catalog(self, identifier, *, source='vscode', kind='user', cwd=None):
        with closing(sqlite3.connect(self.catalog)) as conn, conn:
            conn.execute('INSERT INTO threads VALUES(?,?,?,?,?,?,?)',
                         (identifier, str(self.target) if cwd is None else cwd, str(self.rollout), 0, source, kind, 1577836820))

    def turn(self, status, ordinal, *, started=1577836800, completed=None, end_ordinal=None):
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('INSERT INTO thread_turns VALUES(?,?,?,?,?,?,?,?,?)',
                         ('selected', status, started, completed, ordinal, self.end,
                          ordinal + 1 if end_ordinal is None else end_ordinal, 'turn-' + str(ordinal), 'turn-' + str(ordinal)))

    def projected(self, *, next_byte=None, next_ordinal=12):
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('INSERT INTO thread_history_projection_state VALUES(?,?,?)',
                         ('selected', self.end if next_byte is None else next_byte, next_ordinal))

    def old_and_completed(self):
        self.turn('inProgress', 1)
        self.turn('completed', 10, started=1577836810, completed=1577836820)

    def inspect(self):
        return activity._codex(self.profile, activity._path(self.target), [0])

    def test_exact_guardians_are_filtered_before_matching_cap_but_live_user_remains(self):
        guardian = json.dumps({'subagent': {'other': 'guardian'}})
        with closing(sqlite3.connect(self.catalog)) as conn, conn:
            conn.executemany('INSERT INTO threads VALUES(?,?,?,?,?,?,?)',
                             [('guardian-' + str(index), str(self.target), '/unused', 0, guardian, 'guardian_review', 1577836800)
                              for index in range(activity.MAX_ROWS + 30)])
        self.turn('inProgress', 1)
        self.assertEqual([row['id'] for row in activity._catalog(self.root, target=self.target)], ['selected'])
        self.assertEqual(self.inspect(), 'active-session')

    def test_malformed_and_near_guardians_remain_matching_evidence(self):
        exact = json.dumps({'subagent': {'other': 'guardian'}})
        cases = [('malformed', '{', 'guardian_review'), ('wrong-kind', exact, 'user'),
                 ('extra', json.dumps({'subagent': {'other': 'guardian'}, 'extra': True}), 'guardian_review'),
                 ('other-role', json.dumps({'subagent': {'other': 'worker'}}), 'guardian_review'),
                 ('duplicate', '{"subagent":{"other":"worker"},"subagent":{"other":"guardian"}}', 'guardian_review'),
                 ('binary', exact.encode('utf-8'), 'guardian_review'),
                 ('missing', None, 'guardian_review')]
        for identifier, source, kind in cases:
            self.add_catalog(identifier, source=source, kind=kind)
        self.assertEqual({row['id'] for row in activity._catalog(self.root, target=self.target)},
                         {'selected', *(row[0] for row in cases)})
        with patch.object(activity, 'MAX_ROWS', len(cases)):
            with self.assertRaises(activity.EvidenceError):
                activity._catalog(self.root, target=self.target)

    def test_filtered_guardians_still_count_against_scan_and_time_budgets(self):
        for index in range(5):
            self.add_catalog(str(index), source=json.dumps({'subagent': {'other': 'guardian'}}), kind='guardian_review')
        with patch.object(activity, 'MAX_CATALOG_SCAN', 3):
            with self.assertRaises(activity.EvidenceError):
                activity._catalog(self.root)
        with patch.object(activity.time, 'monotonic', side_effect=[0, 3]):
            with self.assertRaises(activity.EvidenceError):
                activity._catalog(self.root, target=self.target)

    def test_covered_later_terminal_turn_supersedes_older_unfinished_turn(self):
        self.old_and_completed()
        self.projected()
        result = activity._history(self.root, ['selected'])['selected']
        self.assertEqual(result['status'], 'completed')
        self.assertTrue(result['covered'])
        self.assertIsNone(self.inspect())

    def test_newest_live_turn_is_not_dismissed_by_earlier_completion(self):
        self.old_and_completed()
        self.projected()
        self.turn('inProgress', 20, started=1577836830)
        self.assertEqual(activity._history(self.root, ['selected'])['selected']['ordinal'], 20)
        self.assertEqual(self.inspect(), 'active-session')

    def test_projection_gaps_do_not_supersede_unfinished_turns(self):
        self.old_and_completed()
        self.assertEqual(self.inspect(), 'active-session')
        for next_byte, next_ordinal in ((self.end, 11), (self.end - 1, 12)):
            with self.subTest(next_byte=next_byte, next_ordinal=next_ordinal):
                with closing(sqlite3.connect(self.history)) as conn, conn:
                    conn.execute('DELETE FROM thread_history_projection_state')
                self.projected(next_byte=next_byte, next_ordinal=next_ordinal)
                self.assertEqual(self.inspect(), 'active-session')

    def test_inconsistent_terminal_order_and_clocks_do_not_supersede(self):
        self.turn('inProgress', 1, started=1577836821)
        self.turn('completed', 10, started=1577836810, completed=1577836820)
        self.projected()
        self.assertEqual(self.inspect(), 'active-session')
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('UPDATE thread_turns SET started_at=1577836800 WHERE status=?', ('inProgress',))
            conn.execute('UPDATE thread_turns SET rollout_end_ordinal=9 WHERE status=?', ('completed',))
        self.assertEqual(self.inspect(), 'active-session')

    def test_tied_latest_ordinals_and_duplicate_projections_fail_closed(self):
        self.old_and_completed()
        self.projected()
        self.turn('inProgress', 10)
        with self.assertRaises(activity.EvidenceError):
            self.inspect()
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('DELETE FROM thread_turns WHERE status=? AND rollout_ordinal=10', ('inProgress',))
        self.projected()
        with self.assertRaises(activity.EvidenceError):
            self.inspect()

    def test_new_rollout_activity_after_covered_terminal_still_blocks(self):
        self.old_and_completed()
        self.projected()
        with self.rollout.open('a', encoding='utf-8') as stream:
            stream.write(json.dumps({'type': 'event_msg', 'payload': {'type': 'task_started', 'turn_id': 'new'}}) + '\n')
        self.assertEqual(self.inspect(), 'active-session')


class GeminiProfileChecks(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='workspace-gemini-scope-')
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.profile = self.root / 'profile'
        self.profile.mkdir()
        self.target = self.root / 'project'
        self.target.mkdir()
        self.outside = self.root / 'other-project'
        self.outside.mkdir()
        self.old = '2020-01-01T00:00:00Z'

    def row(self, *, status='CASCADE_RUN_STATUS_IDLE', busy=0, killed=0, modified=None, scopes=None):
        return (json.dumps(scopes if scopes is not None else [self.outside.as_uri()]), status, busy, killed,
                self.old if modified is None else modified)

    def store(self, name, rows=(), *, profile=None):
        root = (profile or self.profile) / '.gemini' / name
        root.mkdir(parents=True)
        database = root / 'conversation_summaries.db'
        with closing(sqlite3.connect(database)) as connection:
            with connection:
                connection.execute('CREATE TABLE conversation_summaries '
                                   '(workspace_uris TEXT,status TEXT,not_fully_idle INTEGER,killed INTEGER,last_modified_time TEXT)')
                connection.executemany('INSERT INTO conversation_summaries VALUES (?,?,?,?,?)', rows)
        return database

    def inspect(self, *, profile=None, target=None):
        return activity._gemini(profile or self.profile, activity._path(target or self.target), [0])

    def probe(self):
        with patch.object(activity, '_cli_processes', return_value=None):
            return activity.probe(self.target, self.profile)

    def test_old_idle_history_is_filtered_before_the_matching_row_cap(self):
        legacy = ('unusable historical scope', 'CASCADE_RUN_STATUS_IDLE', 0, 0, self.old)
        self.store('antigravity', [legacy] * 161 + [self.row(killed=1)] * 16)
        self.store('antigravity-worker', [legacy] * 2119)
        self.store('antigravity-worker-auth-check', [legacy] * 8)
        self.store('antigravity-worker-text', [legacy] * 3579)
        self.assertIsNone(self.inspect())
        self.assertEqual(self.probe(), {'allow': True, 'reason': None})

    def test_worker_only_installation_and_absent_provider_are_distinct(self):
        self.assertIsNone(self.inspect())
        (self.profile / '.gemini').mkdir()
        with self.assertRaises(activity.EvidenceError):
            self.inspect()
        self.store('antigravity-worker', [self.row()])
        self.assertIsNone(self.inspect())

    def test_main_ui_running_work_keeps_its_scope_and_never_ages_out(self):
        self.store('antigravity', [self.row(status='CASCADE_RUN_STATUS_RUNNING', busy=1)])
        self.assertIsNone(self.inspect())
        self.assertEqual(self.inspect(target=self.outside), 'active-session')

    def test_headless_running_profiles_hold_unrelated_targets_even_when_old(self):
        for name in ('antigravity-worker', 'antigravity-worker-auth-check', 'antigravity-worker-text'):
            with self.subTest(profile=name):
                profile = self.root / name
                self.store(name, [self.row(status='CASCADE_RUN_STATUS_RUNNING', busy=1)], profile=profile)
                self.assertEqual(self.inspect(profile=profile), 'worker-active')
                self.assertEqual(self.inspect(profile=profile, target=self.outside), 'worker-active')

    def test_headless_unknown_scope_does_not_exclude_running_work(self):
        row = ('not valid scope JSON', 'CASCADE_RUN_STATUS_RUNNING', 0, 0, self.old)
        self.store('antigravity-worker-text', [row])
        self.assertEqual(self.inspect(), 'worker-active')

    def test_busy_idle_worker_is_not_terminal_history(self):
        self.store('antigravity-worker', [self.row(busy=1)])
        self.assertEqual(self.inspect(), 'worker-active')

    def test_recent_idle_worker_has_a_distinct_quiet_period_hold(self):
        recent = (datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat()
        self.store('antigravity-worker', [self.row(modified=recent)])
        self.assertEqual(self.inspect(), 'worker-settling')
        self.store('antigravity-worker-text', [self.row(status='CASCADE_RUN_STATUS_RUNNING', busy=1)])
        self.assertEqual(self.inspect(), 'worker-active')

    def test_recent_idle_main_ui_keeps_the_existing_uncertainty_reason(self):
        recent = (datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat()
        self.store('antigravity', [self.row(modified=recent, scopes=[self.target.as_uri()])])
        self.assertEqual(self.inspect(), 'activity-uncertain')

    def test_unscoped_active_main_ui_has_a_specific_hold_without_aging_out(self):
        recent = (datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat()
        scopes = ('', None, 'not valid scope JSON', '[]', '["relative/folder"]', '{"folder":"unknown"}')
        for index, scope in enumerate(scopes):
            for status, busy in (('CASCADE_RUN_STATUS_RUNNING', 0), ('CASCADE_RUN_STATUS_IDLE', 1)):
                for modified in (recent, self.old):
                    with self.subTest(scope=scope, status=status, modified=modified):
                        profile = self.root / ('active-' + str(index) + '-' + str(busy) + '-' + str(modified == self.old))
                        self.store('antigravity', [(scope, status, busy, 0, modified)], profile=profile)
                        self.assertEqual(self.inspect(profile=profile), 'gemini-scope-unknown')

    def test_unscoped_recent_idle_main_ui_is_uncertain_and_durable_quiet_is_idle(self):
        recent = (datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat()
        for index, modified in enumerate((recent, self.old)):
            with self.subTest(modified=modified):
                profile = self.root / ('idle-' + str(index))
                self.store('antigravity', [('', 'CASCADE_RUN_STATUS_IDLE', 0, 0, modified)], profile=profile)
                self.assertEqual(self.inspect(profile=profile), 'activity-uncertain' if modified == recent else None)

    def test_main_ui_malformed_lifecycle_is_not_reported_as_known_unscoped_work(self):
        future = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
        cases = [('UNKNOWN', 1, 0, self.old), ('CASCADE_RUN_STATUS_RUNNING', None, 0, self.old),
                 ('CASCADE_RUN_STATUS_RUNNING', 1, 2, self.old), ('CASCADE_RUN_STATUS_RUNNING', 1, 0, None),
                 ('CASCADE_RUN_STATUS_RUNNING', 1, 0, 'unknown'), ('CASCADE_RUN_STATUS_RUNNING', 1, 0, future)]
        for index, fields in enumerate(cases):
            for scoped in (False, True):
                with self.subTest(case=index, scoped=scoped):
                    profile = self.root / ('malformed-' + str(index) + '-' + str(scoped))
                    scope = json.dumps([self.target.as_uri()]) if scoped else ''
                    self.store('antigravity', [(scope, *fields)], profile=profile)
                    self.assertEqual(self.inspect(profile=profile), 'activity-uncertain')

    def test_unrelated_scoped_main_work_does_not_become_a_global_scope_hold(self):
        self.store('antigravity', [self.row(status='CASCADE_RUN_STATUS_RUNNING', busy=1)])
        self.assertIsNone(self.inspect())
        self.assertEqual(self.inspect(target=self.outside), 'active-session')

    def test_unknown_gemini_scope_reason_reaches_sync_without_claiming_idle(self):
        recent = (datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat()
        self.store('antigravity', [('', 'CASCADE_RUN_STATUS_RUNNING', 1, 0, recent)])
        with patch.object(activity, '_cli_processes', side_effect=AssertionError('Known hold must precede process inspection')):
            result = activity.probe(self.target, self.profile)
        self.assertEqual(result, {'allow': False, 'reason': 'gemini-scope-unknown'})
        with self.assertRaises(sync.Blocked) as blocked:
            sync._activity(self.target, self.profile, lambda *_: result)
        self.assertEqual(blocked.exception.reason, 'gemini-scope-unknown')
        self.assertIn(blocked.exception.reason, sync.REASONS)

    def test_unknown_lifecycle_flags_and_times_require_review(self):
        future = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
        cases = [self.row(status='UNKNOWN', busy=1), self.row(busy=None), self.row(killed=2),
                 self.row(status='CASCADE_RUN_STATUS_RUNNING', modified='unknown'),
                 self.row(status='CASCADE_RUN_STATUS_RUNNING', modified=future),
                 (None, 'CASCADE_RUN_STATUS_IDLE', 0, 0, None)]
        for index, row in enumerate(cases):
            with self.subTest(case=index):
                profile = self.root / ('case-' + str(index))
                self.store('antigravity-worker', [row], profile=profile)
                self.assertEqual(self.inspect(profile=profile), 'activity-uncertain')

    def test_killed_worker_records_are_durable_even_without_historical_scope(self):
        self.store('antigravity-worker', [(None, 'CASCADE_RUN_STATUS_RUNNING', 1, 1, None)] * (activity.MAX_ROWS + 20))
        self.assertIsNone(self.inspect())

    def test_matching_row_overflow_is_still_unavailable_evidence(self):
        self.store('antigravity-worker', [self.row(status='UNKNOWN')] * (activity.MAX_ROWS + 1))
        self.assertEqual(self.probe(), {'allow': False, 'reason': 'activity-provider-unavailable'})

    def test_scan_budget_is_shared_across_profiles_including_idle_rows(self):
        self.store('antigravity-worker', [self.row()] * 4)
        self.store('antigravity-worker-text', [self.row()] * 5)
        with patch.object(activity, 'MAX_CATALOG_SCAN', 8):
            with self.assertRaises(activity.EvidenceError):
                self.inspect()

    def test_sql_time_budget_fails_closed(self):
        self.store('antigravity-worker', [self.row()])
        calls = [0]
        def clock():
            calls[0] += 1
            return 0 if calls[0] == 1 else 3
        with patch.object(activity.time, 'monotonic', side_effect=clock):
            with self.assertRaises(activity.EvidenceError):
                self.inspect()

    def test_profile_and_directory_entry_limits_fail_closed(self):
        self.store('antigravity')
        self.store('antigravity-worker')
        with patch.object(activity, 'MAX_GEMINI_PROFILES', 1):
            with self.assertRaises(activity.EvidenceError):
                self.inspect()
        with patch.object(activity, 'MAX_GEMINI_ENTRIES', 1):
            with self.assertRaises(activity.EvidenceError):
                self.inspect()

    def test_matching_linked_profile_or_database_is_rejected(self):
        self.store('antigravity')
        database = self.store('antigravity-worker')
        real = activity._reparse
        for linked in (database.parent, database):
            with self.subTest(link=linked.name), patch.object(activity, '_reparse', side_effect=lambda path: Path(path) == linked or real(path)):
                self.assertEqual(self.probe(), {'allow': False, 'reason': 'activity-provider-unavailable'})

    def test_missing_corrupt_and_partial_worker_stores_fail_closed(self):
        self.store('antigravity')
        root = self.profile / '.gemini' / 'antigravity-worker'
        root.mkdir()
        self.assertEqual(self.probe()['reason'], 'activity-provider-unavailable')
        database = root / 'conversation_summaries.db'
        database.write_bytes(b'not a SQLite database')
        self.assertEqual(self.probe()['reason'], 'activity-provider-unavailable')
        database.unlink()
        with closing(sqlite3.connect(database)) as connection:
            connection.execute('CREATE TABLE conversation_summaries (status TEXT)')
        self.assertEqual(self.probe()['reason'], 'activity-provider-unavailable')

    def test_unreadable_provider_directory_fails_closed(self):
        self.store('antigravity')
        with patch.object(activity.os, 'scandir', side_effect=PermissionError()):
            self.assertEqual(self.probe()['reason'], 'activity-provider-unavailable')

    def test_plain_worker_log_file_is_not_a_profile(self):
        self.store('antigravity')
        (self.profile / '.gemini' / 'antigravity-worker.log').write_text('fixture', encoding='utf-8')
        self.assertIsNone(self.inspect())

    def test_worker_protection_reasons_reach_the_updater_without_process_inspection(self):
        database = self.store('antigravity-worker', [self.row(status='CASCADE_RUN_STATUS_RUNNING', busy=1)])
        recent = (datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat()
        for expected in ('worker-active', 'worker-settling'):
            with self.subTest(reason=expected):
                if expected == 'worker-settling':
                    with closing(sqlite3.connect(database)) as connection:
                        with connection:
                            connection.execute('UPDATE conversation_summaries SET status=?,not_fully_idle=0,last_modified_time=?',
                                               ('CASCADE_RUN_STATUS_IDLE', recent))
                with patch.object(activity, '_cli_processes', side_effect=AssertionError('Known worker hold must precede process inspection')):
                    result = activity.probe(self.target, self.profile)
                self.assertEqual(result, {'allow': False, 'reason': expected})
                with self.assertRaises(sync.Blocked) as blocked:
                    sync._activity(self.target, self.profile, lambda *_: result)
                self.assertEqual(blocked.exception.reason, expected)


class CanonicalInterruptionChecks(unittest.TestCase):
    """Synthetic tool envelopes and SQLite stores, never installed profiles."""
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='canonical-interruption-fixture-')
        self.addCleanup(self.temporary.cleanup)
        self.base = Path(self.temporary.name)
        self.profile = self.base / 'synthetic-profile'
        self.root = self.profile / '.codex'
        (self.root / 'sessions').mkdir(parents=True)
        self.target = self.base / 'estate' / 'synthetic-project'
        (self.target / '.git').mkdir(parents=True)
        self.state = self.base / 'synthetic-state'
        self.state.mkdir()
        self.catalog = self.root / 'state_1.sqlite'
        self.history = self.root / 'thread_history_1.sqlite'
        self.observed = 1_577_837_000
        self.clock = self.observed + 10
        self.child_id, self.parent_id = 'synthetic-child', 'synthetic-parent'
        self.child_turn, self.parent_turn = 'synthetic-child-turn', 'synthetic-parent-turn'
        self.origin_turn = 'synthetic-parent-origin-turn'
        self.child_start, self.child_update = self.observed - 1000, self.observed - 900
        self.parent_start, self.parent_complete = self.observed - 500, self.observed - 120
        self.spawn = {'subagent': {'thread_spawn': {'parent_thread_id': self.parent_id, 'depth': 1,
            'agent_path': '/root/synthetic_child', 'agent_nickname': 'Synthetic', 'agent_role': None}}}
        with closing(sqlite3.connect(self.catalog)) as conn, conn:
            conn.execute('CREATE TABLE threads(id TEXT,cwd TEXT,rollout_path TEXT,archived INTEGER,source TEXT,thread_source TEXT,updated_at_ms INTEGER)')
            for identifier, source, kind, changed in (
                    (self.child_id, json.dumps(self.spawn), 'subagent', self.child_update),
                    (self.parent_id, 'vscode', 'user', self.parent_complete + 1)):
                conn.execute('INSERT INTO threads VALUES(?,?,?,?,?,?,?)', (identifier, str(self.target),
                    str(self.root / 'sessions' / (identifier + '.jsonl')), 0, source, kind,
                    changed * 1000 + (813 if identifier == self.child_id else 74)))
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('CREATE TABLE thread_turns(thread_id TEXT,status TEXT,started_at INTEGER,completed_at INTEGER,rollout_ordinal INTEGER,rollout_end_byte_offset INTEGER,rollout_end_ordinal INTEGER,turn_id TEXT,root_turn_id TEXT)')
            conn.execute('CREATE TABLE thread_history_projection_state(thread_id TEXT,next_rollout_byte_offset INTEGER,next_rollout_ordinal INTEGER)')
            conn.executemany('INSERT INTO thread_turns VALUES(?,?,?,?,?,?,?,?,?)', [
                (self.child_id, 'inProgress', self.child_start, None, 10, None, None, self.child_turn, self.origin_turn),
                (self.parent_id, 'inProgress', self.child_start - 10, None, 1, None, None,
                 self.origin_turn, self.origin_turn),
                (self.parent_id, 'completed', self.parent_start, self.parent_complete, 20, 100, 21,
                 self.parent_turn, self.parent_turn)])
            conn.executemany('INSERT INTO thread_history_projection_state VALUES(?,?,?)',
                             [(self.child_id, 50, 11), (self.parent_id, 100, 22)])
        (self.root / 'sessions' / (self.parent_id + '.jsonl')).write_bytes(b'x' * 100)
        self.child_envelope = self.base / 'synthetic-child-envelope.json'
        self.parent_envelope = self.base / 'synthetic-parent-envelope.json'
        self.envelope(self.child_envelope, self.child_id, self.child_turn, 'interrupted', self.child_start,
                      None, self.child_update)
        self.envelope(self.parent_envelope, self.parent_id, self.parent_turn, 'completed', self.parent_start,
                      self.parent_complete, self.parent_complete + 1)
        self.addCleanup(patch.stopall)
        self.binding = {'root': activity._path(self.target.parent), 'target': activity._path(self.target),
                        'runtime': {'sourceCommit': 'a' * 40, 'pid': 123, 'creationFiletime': 'synthetic-generation'},
                        'helper': {'sha256': 'b' * 64, 'bytes': 123}}
        self.boundary = patch.object(activity, '_canonical_runtime_binding', return_value=self.binding).start()
        patch.object(activity, '_canonical_now', side_effect=lambda: self.clock).start()
        patch.object(activity, '_cli_processes', return_value=None).start()

    def envelope(self, path, identifier, turn, status, started, completed, updated):
        body = {'schemaVersion': 1, 'thread': {'id': identifier, 'kind': 'codex', 'hostId': 'local',
            'title': 'SECRET_TITLE_MUST_NOT_SURVIVE', 'preview': 'SECRET_PREVIEW_MUST_NOT_SURVIVE',
            'status': {'type': 'notLoaded'}, 'cwd': str(self.target), 'createdAt': self.child_start - 100,
            'updatedAt': updated}, 'page': {'order': 'newest_first', 'limit': 1, 'hasMore': True,
            'nextCursor': 'synthetic-older-cursor'}, 'turns': [{'id': turn, 'status': status, 'error': None,
            'startedAt': started, 'completedAt': completed, 'durationMs': None,
            'items': [{'type': 'userMessage', 'text': 'SECRET_PROMPT_MUST_NOT_SURVIVE'}]}]}
        value = {'tool': 'mcp__codex_app__read_thread', 'arguments': {'threadId': identifier,
            'turnLimit': 1, 'itemLimit': 1, 'maxOutputCharsPerItem': 0, 'includeTurns': True,
            'includeOutputs': False}, 'result': {'content': [{'type': 'text', 'text': json.dumps(body)}],
            'isError': False}}
        path.write_text(json.dumps(value), encoding='utf-8')

    def record(self, **kwargs):
        return activity.record_canonical_interruption(self.profile, self.target, self.state,
            self.child_envelope, self.parent_envelope, observed_at=kwargs.pop('observed_at', self.observed), **kwargs)

    def inspect(self, scope='ordinary-primary'):
        return activity.probe(self.target, self.profile, state=self.state, canonical_scope=scope)

    def change(self, path, update):
        value = json.loads(path.read_text(encoding='utf-8'))
        body = json.loads(value['result']['content'][0]['text'])
        update(value, body)
        value['result']['content'][0]['text'] = json.dumps(body)
        path.write_text(json.dumps(value), encoding='utf-8')

    def test_opt_in_receipt_unblocks_only_exact_interrupted_child_without_provider_edits(self):
        before = {path: hashlib.sha256(path.read_bytes()).hexdigest() for path in (self.catalog, self.history)}
        self.assertFalse(self.inspect()['allow'])
        receipt = self.record()
        self.assertFalse(self.inspect(None)['allow'])
        self.assertFalse(self.inspect('family')['allow'])
        self.assertTrue(self.inspect()['allow'])
        self.assertEqual(receipt['expiresAt'], self.observed + 300)
        self.assertEqual(before, {path: hashlib.sha256(path.read_bytes()).hexdigest() for path in before})

    def test_receipt_saves_metadata_and_raw_envelope_hashes_without_captured_content(self):
        self.record()
        raw = (self.state / activity.CANONICAL_INTERRUPTION_FILE).read_text(encoding='utf-8')
        self.assertNotIn('SECRET_', raw)
        record = json.loads(raw)
        self.assertEqual(record['child']['sha256'], hashlib.sha256(self.child_envelope.read_bytes()).hexdigest())
        self.assertEqual(record['parent']['sha256'], hashlib.sha256(self.parent_envelope.read_bytes()).hexdigest())
        self.assertEqual(record['observedAt'], self.observed)

    def test_stale_future_overlong_and_import_time_renewal_are_rejected(self):
        for observed, ttl in ((self.clock + 1, 300), (self.clock - 300, 300),
                              (self.observed, 301), (self.observed, True)):
            with self.subTest(observed=observed, ttl=ttl), self.assertRaises(activity.EvidenceError):
                self.record(observed_at=observed, ttl_seconds=ttl)
        self.record()
        original = (self.state / activity.CANONICAL_INTERRUPTION_FILE).read_bytes()
        self.clock = self.observed + 301
        self.assertFalse(self.inspect()['allow'])
        with self.assertRaises(activity.EvidenceError):
            self.record()
        self.assertEqual((self.state / activity.CANONICAL_INTERRUPTION_FILE).read_bytes(), original)

    def test_expiry_during_evidence_read_does_not_allow(self):
        self.record()
        def slow_boundary(*_):
            self.clock = self.observed + 301
            return self.binding
        self.boundary.side_effect = slow_boundary
        self.assertFalse(self.inspect()['allow'])

    def test_new_child_rollout_and_changed_parent_rollout_are_not_dismissed(self):
        self.record()
        child = self.root / 'sessions' / (self.child_id + '.jsonl')
        child.write_text('synthetic new rollout', encoding='utf-8')
        self.assertFalse(self.inspect()['allow'])
        child.unlink()
        parent = self.root / 'sessions' / (self.parent_id + '.jsonl')
        with parent.open('ab') as stream:
            stream.write(b'new')
        self.assertFalse(self.inspect()['allow'])

    def test_child_parent_catalog_history_and_raw_projection_drift_reject(self):
        changes = [('catalog', 'UPDATE threads SET updated_at_ms=updated_at_ms+1 WHERE id=?', self.child_id),
            ('catalog', 'UPDATE threads SET updated_at_ms=updated_at_ms+1 WHERE id=?', self.parent_id),
            ('history', 'UPDATE thread_turns SET root_turn_id=? WHERE thread_id=?', ('changed', self.child_id)),
            ('history', 'UPDATE thread_history_projection_state SET next_rollout_byte_offset=51 WHERE thread_id=?', self.child_id),
            ('history', 'UPDATE thread_history_projection_state SET next_rollout_byte_offset=101 WHERE thread_id=?', self.parent_id)]
        for database, sql, parameters in changes:
            with self.subTest(sql=sql):
                self.record()
                path = getattr(self, database)
                original = path.read_bytes()
                with closing(sqlite3.connect(path)) as conn, conn:
                    conn.execute(sql, parameters if isinstance(parameters, tuple) else (parameters,))
                self.assertFalse(self.inspect()['allow'])
                path.write_bytes(original)

    def test_parent_live_ambiguous_or_uncovered_state_rejects(self):
        for sql in ('UPDATE thread_turns SET status="inProgress",completed_at=NULL WHERE thread_id="synthetic-parent"',
                    'UPDATE thread_history_projection_state SET next_rollout_ordinal=21 WHERE thread_id="synthetic-parent"',
                    'INSERT INTO thread_history_projection_state VALUES("synthetic-parent",100,22)',
                    'INSERT INTO thread_turns SELECT * FROM thread_turns WHERE thread_id="synthetic-child"'):
            with self.subTest(sql=sql):
                original = self.history.read_bytes()
                with closing(sqlite3.connect(self.history)) as conn, conn:
                    conn.execute(sql)
                with self.assertRaises(activity.EvidenceError):
                    self.record()
                self.assertFalse(self.inspect()['allow'])
                self.history.write_bytes(original)

    def test_user_guardian_root_wrong_depth_and_unknown_source_fields_reject(self):
        original = self.catalog.read_bytes()
        cases = [('vscode', 'user'), ('{}', 'subagent'), ('{}', 'guardian_review'),
                 (json.dumps(self.spawn).encode('utf-8'), 'subagent')]
        for key, value in (('depth', 2), ('parent_thread_id', 'other-parent'), ('agent_path', '/root/task/nested'),
                           ('agent_role', 'guardian'), ('unknown', True)):
            source = json.loads(json.dumps(self.spawn))
            source['subagent']['thread_spawn'][key] = value
            cases.append((json.dumps(source), 'subagent'))
        for source, kind in cases:
            with self.subTest(source=source, kind=kind):
                with closing(sqlite3.connect(self.catalog)) as conn, conn:
                    conn.execute('UPDATE threads SET source=?,thread_source=? WHERE id=?', (source, kind, self.child_id))
                with self.assertRaises(activity.EvidenceError):
                    self.record()
                self.catalog.write_bytes(original)

    def test_changed_envelope_metadata_or_raw_content_invalidates_receipt(self):
        self.record()
        for path in (self.child_envelope, self.parent_envelope):
            original = path.read_bytes()
            self.change(path, lambda _env, body: body['turns'][0]['items'].append({'type': 'text', 'text': 'new'}))
            self.assertFalse(self.inspect()['allow'])
            path.write_bytes(original)

    def test_unknown_foreign_live_or_nonlatest_canonical_envelopes_reject(self):
        original = self.child_envelope.read_bytes()
        changes = [lambda env, _body: env.update(tool='other-tool'),
            lambda env, _body: env['arguments'].update(includeOutputs=True),
            lambda _env, body: body['thread'].update(hostId='cloud'),
            lambda _env, body: body['thread'].update(kind='claude'),
            lambda _env, body: body['thread'].update(status={'type': 'active'}),
            lambda _env, body: body['turns'][0].update(status='inProgress'),
            lambda _env, body: body['turns'][0].pop('completedAt'),
            lambda _env, body: body['page'].update(order='oldest_first'),
            lambda _env, body: body['turns'][0].update(id='unmatched-turn')]
        for change in changes:
            with self.subTest(change=changes.index(change)):
                self.change(self.child_envelope, change)
                with self.assertRaises(activity.EvidenceError):
                    self.record()
                self.child_envelope.write_bytes(original)

    def test_runtime_helper_or_profile_changes_reject_and_native_gates_still_apply(self):
        self.record()
        self.boundary.return_value = {**self.binding, 'runtime': {'pid': 124}}
        self.assertFalse(self.inspect()['allow'])
        self.boundary.return_value = self.binding
        with patch.object(activity, '_cli_processes', return_value='activity-process-unavailable'):
            self.assertEqual(self.inspect(), {'allow': False, 'reason': 'activity-process-unavailable'})
        with patch.object(activity, '_canonical_runtime_binding', side_effect=activity.EvidenceError()):
            self.assertFalse(self.inspect()['allow'])

    def test_family_registered_store_is_refused_even_with_explicit_scope(self):
        self.record()
        (self.target / '.git' / 'worktrees').mkdir()
        self.assertFalse(self.inspect()['allow'])
        with self.assertRaises(activity.EvidenceError):
            self.record()

    def test_deadline_exposes_original_fixed_expiry_and_never_renews(self):
        self.record()
        value = activity.canonical_interruption_deadline(self.profile, self.target, self.state)
        self.assertEqual(value['expiresAt'], self.observed + 300)
        self.assertEqual(value['remainingSeconds'], 290)
        self.clock += 25
        later = activity.canonical_interruption_deadline(self.profile, self.target, self.state)
        self.assertEqual(later['expiresAt'], value['expiresAt'])
        self.assertEqual(later['remainingSeconds'], 265)
        self.clock = self.observed + 300
        self.assertIsNone(activity.canonical_interruption_deadline(self.profile, self.target, self.state))

    def test_another_live_user_is_never_covered_by_child_receipt(self):
        self.record()
        with closing(sqlite3.connect(self.catalog)) as conn, conn:
            conn.execute('INSERT INTO threads VALUES(?,?,?,?,?,?,?)', ('synthetic-live-user', str(self.target),
                str(self.root / 'sessions' / 'synthetic-live-user.jsonl'), 0, 'vscode', 'user', self.observed))
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('INSERT INTO thread_turns VALUES(?,?,?,?,?,?,?,?,?)', ('synthetic-live-user', 'inProgress',
                self.observed, None, 1, None, None, 'synthetic-live-turn', 'synthetic-live-turn'))
        self.assertEqual(self.inspect(), {'allow': False, 'reason': 'active-session'})

    def test_completed_parent_anchor_is_explicitly_pinned_even_when_not_active_or_latest(self):
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('UPDATE thread_turns SET status="completed",completed_at=? WHERE turn_id=?',
                         (self.child_start + 10, self.origin_turn))
        self.record()
        self.assertTrue(self.inspect()['allow'])
        with closing(sqlite3.connect(self.history)) as conn, conn:
            conn.execute('UPDATE thread_turns SET started_at=started_at-1 WHERE turn_id=?', (self.origin_turn,))
        self.assertFalse(self.inspect()['allow'])

    def test_missing_or_tied_parent_anchor_is_not_inferred(self):
        original = self.history.read_bytes()
        for sql in ('DELETE FROM thread_turns WHERE turn_id="synthetic-parent-origin-turn"',
                    'INSERT INTO thread_turns SELECT * FROM thread_turns WHERE turn_id="synthetic-parent-origin-turn"'):
            with self.subTest(sql=sql):
                with closing(sqlite3.connect(self.history)) as conn, conn:
                    conn.execute(sql)
                with self.assertRaises(activity.EvidenceError):
                    self.record()
                self.history.write_bytes(original)

    def test_malformed_linked_and_oversized_envelopes_never_publish_receipt(self):
        original = self.child_envelope.read_bytes()
        for raw in (b'{', b'{"tool":1,"tool":2}', b' ' * (activity.MAX_CANONICAL_BYTES + 1)):
            self.child_envelope.write_bytes(raw)
            with self.assertRaises((activity.EvidenceError, ValueError)):
                self.record()
            self.assertFalse((self.state / activity.CANONICAL_INTERRUPTION_FILE).exists())
        self.child_envelope.write_bytes(original)
        real = activity._reparse
        with patch.object(activity, '_reparse', side_effect=lambda path: Path(path) == self.child_envelope or real(path)):
            with self.assertRaises(activity.EvidenceError):
                self.record()

    def test_naive_observation_and_changed_profile_have_no_receipt_authority(self):
        with self.assertRaises(activity.EvidenceError):
            self.record(observed_at='2020-01-01T00:00:00')
        self.record()
        other = self.base / 'other-synthetic-profile'
        other.mkdir()
        self.assertIsNone(activity.canonical_interruption_deadline(other, self.target, self.state))

    def test_file_ctime_is_compared_within_each_api_and_opened_drift_is_refused(self):
        original = activity.os.fstat
        def values(info, **changes):
            return SimpleNamespace(**{**{name: getattr(info, name) for name in
                ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns')}, **changes})
        # CPython 3.12 on Windows reports creation time through path stat and
        # change time through fstat. Different clocks do not imply file drift.
        with patch.object(activity.os, 'fstat', side_effect=lambda fd:
                values(original(fd), st_ctime_ns=123)):
            document, digest = activity._canonical_json(self.child_envelope)
        self.assertEqual(document['arguments']['threadId'], self.child_id)
        self.assertEqual(digest, hashlib.sha256(self.child_envelope.read_bytes()).hexdigest())
        for field in ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns'):
            with self.subTest(field=field):
                count = 0
                def changing(fd):
                    nonlocal count
                    count += 1
                    info = original(fd)
                    return values(info, **{field: getattr(info, field) + (count - 1)})
                with patch.object(activity.os, 'fstat', side_effect=changing):
                    with self.assertRaises(activity.EvidenceError):
                        activity._canonical_json(self.child_envelope)

    def test_original_path_metadata_drift_is_refused_after_stable_opened_read(self):
        info = self.child_envelope.stat()
        changed = SimpleNamespace(**{name: getattr(info, name) for name in
            ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns')}, st_ctime_ns=info.st_ctime_ns + 1)
        with patch.object(activity, '_canonical_plain', return_value=self.child_envelope), \
                patch.object(Path, 'stat', side_effect=[info, changed]):
            with self.assertRaises(activity.EvidenceError):
                activity._canonical_json(self.child_envelope)

    def test_runtime_helper_binding_and_receipt_field_changes_fail_closed(self):
        self.record()
        self.boundary.return_value = {**self.binding, 'helper': {'sha256': 'c' * 64, 'bytes': 123}}
        self.assertFalse(self.inspect()['allow'])
        self.boundary.return_value = self.binding
        path = self.state / activity.CANONICAL_INTERRUPTION_FILE
        original = path.read_bytes()
        value = json.loads(original)
        value['expiresAt'] += 1
        path.write_text(json.dumps(value), encoding='utf-8')
        self.assertFalse(self.inspect()['allow'])
        path.write_bytes(original)


if __name__ == '__main__':
    unittest.main()
