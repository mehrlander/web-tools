"""Keep repository activity bounded without unrelated catalog overflow."""
from pathlib import Path
from contextlib import closing
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).parents[1] / 'worker'))
import workspace_activity as activity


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


if __name__ == '__main__':
    unittest.main()
