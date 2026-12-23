"""Tests de persistance SQLite des préférences scolaires, version v0.9.6."""
import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path

MODULE = Path(__file__).resolve().parents[1] / 'backend' / 'school_preferences.py'
DEFAULT_PRIORITY = ['holiday', 'weekend', 'school']


class SchoolPreferencesTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp.name) / 'test.sqlite'
        self.db = self.connect()
        spec = importlib.util.spec_from_file_location('school_preferences', MODULE)
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)

    def tearDown(self):
        self.db.close()
        self.temp.cleanup()

    def connect(self):
        db = sqlite3.connect(self.db_path)
        db.row_factory = sqlite3.Row
        return db

    def test_default_and_reopen(self):
        initial = self.module.read(self.db)
        self.assertEqual(initial['priority'], DEFAULT_PRIORITY)
        self.assertIn('zones', initial)
        self.assertIn('base', initial)
        self.db.close()
        self.db = self.connect()
        self.assertEqual(self.module.read(self.db), initial)

    def test_multizone_persists_after_reopen(self):
        expected = {'zones': ['A', 'C'], 'base': '#336699', 'priority': DEFAULT_PRIORITY}
        with self.db:
            self.module.write(self.db, expected)
        self.db.close()
        self.db = self.connect()
        self.assertEqual(self.module.read(self.db), expected)

    def test_no_zone_is_allowed_and_persistent(self):
        with self.db:
            self.module.write(self.db, {'zones': [], 'base': '#b8b778'})
        self.db.close()
        self.db = self.connect()
        self.assertEqual(self.module.read(self.db)['zones'], [])

    def test_invalid_data_rejected_without_changing_saved_values(self):
        expected = {'zones': ['B'], 'base': '#abcdef', 'priority': DEFAULT_PRIORITY}
        with self.db:
            self.module.write(self.db, expected)
        for invalid in (
            {'zones': ['A', 'A'], 'base': '#123456'},
            {'zones': ['D'], 'base': '#123456'},
            {'zones': ['A'], 'base': 'red'},
            {'zones': ['A'], 'base': '#123456', 'priority': ['school', 'school', 'weekend']},
        ):
            with self.subTest(invalid=invalid):
                with self.assertRaises(ValueError):
                    with self.db:
                        self.module.write(self.db, invalid)
                self.assertEqual(self.module.read(self.db), expected)

    def test_priority_reorder_persists_after_reopen(self):
        expected = {'zones': ['B'], 'base': '#abcdef', 'priority': ['school', 'holiday', 'weekend']}
        with self.db:
            self.module.write(self.db, expected)
        self.db.close()
        self.db = self.connect()
        self.assertEqual(self.module.read(self.db), expected)


if __name__ == '__main__':
    unittest.main()
