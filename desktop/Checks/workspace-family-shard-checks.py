"""Fast coverage checks for the recovery suite's optional CI partition."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('family_migration_checks',
                                            Path(__file__).with_name('workspace-family-migration-checks.py'))
checks = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checks)
INDEX = 'WEBTOOLS_FAMILY_CHECK_SHARD_INDEX'
COUNT = 'WEBTOOLS_FAMILY_CHECK_SHARD_COUNT'


class ShardSelectionChecks(unittest.TestCase):
    def setUp(self):
        self.names = checks.discover_test_names(checks)

    def test_default_invocation_retains_the_entire_real_suite(self):
        selected, index, count = checks.select_test_shard(self.names, {})
        self.assertTrue(selected)
        self.assertEqual(selected, self.names)
        self.assertEqual((index, count), (0, 1))

    def test_two_ci_shards_are_disjoint_and_cover_every_real_method(self):
        shards = [checks.select_test_shard(self.names, {INDEX: str(index), COUNT: '2'})[0]
                  for index in range(2)]
        self.assertEqual(set(shards[0]) | set(shards[1]), set(self.names))
        self.assertFalse(set(shards[0]) & set(shards[1]))
        self.assertTrue(all(shards))
        self.assertLessEqual(abs(len(shards[0]) - len(shards[1])), 1)
        crash = 'NativeFixtureChecks.test_every_move_repair_layout_and_terminal_crash_boundary'
        resumed = 'NativeFixtureChecks.test_recovery_can_resume_after_moves_repair_and_pointer_restoration'
        self.assertIn(crash, self.names)
        self.assertIn(resumed, self.names)
        self.assertNotEqual(next(i for i, shard in enumerate(shards) if crash in shard),
                            next(i for i, shard in enumerate(shards) if resumed in shard))

    def test_input_order_does_not_change_assignment(self):
        for index in range(2):
            environment = {INDEX: str(index), COUNT: '2'}
            self.assertEqual(checks.select_test_shard(reversed(self.names), environment),
                             checks.select_test_shard(self.names, environment))

    def test_every_supported_count_covers_once_without_empty_shards(self):
        for count in range(1, len(self.names) + 1):
            with self.subTest(count=count):
                shards = [checks.select_test_shard(self.names, {INDEX: str(index), COUNT: str(count)})[0]
                          for index in range(count)]
                self.assertTrue(all(shards))
                combined = [name for shard in shards for name in shard]
                self.assertEqual(sorted(combined), self.names)

    def test_partial_configuration_is_rejected(self):
        for environment in ({INDEX: '0'}, {COUNT: '2'}):
            with self.subTest(environment=environment), self.assertRaises(ValueError):
                checks.select_test_shard(self.names, environment)

    def test_invalid_bounds_and_formats_are_rejected(self):
        invalid = [('', '2'), ('-1', '2'), ('1', '0'), ('2', '2'), ('0', '-2'),
                   ('0', str(len(self.names) + 1)), ('0.0', '2'), (' 0', '2'), ('0', '2 '),
                   ('0', 'two'), ('false', '2'), ('٠', '2'), (None, '2')]
        for index, count in invalid:
            with self.subTest(index=index, count=count), self.assertRaises(ValueError):
                checks.select_test_shard(self.names, {INDEX: index, COUNT: count})

    def test_empty_or_duplicate_method_sets_are_rejected(self):
        for names in ([], [self.names[0], self.names[0]]):
            with self.subTest(names=names), self.assertRaises(ValueError):
                checks.select_test_shard(names, {})


if __name__ == '__main__':
    unittest.main(verbosity=2)
