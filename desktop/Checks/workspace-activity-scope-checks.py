"""Keep repository activity bounded without unrelated catalog overflow."""
from pathlib import Path
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
import sqlite3
import sys
import tempfile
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


if __name__ == '__main__':
    unittest.main()
