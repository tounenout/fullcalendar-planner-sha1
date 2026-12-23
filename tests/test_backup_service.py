import hashlib
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from backup_service import BackupService

class BackupServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.db = root / 'planner.db'
        self.backups = root / 'backups'
        self.backups.mkdir()
        with sqlite3.connect(self.db) as db:
            db.execute('CREATE TABLE events (id INTEGER PRIMARY KEY, title TEXT)')
            db.execute('INSERT INTO events(title) VALUES (?)', ('Test congé',))
        self.service = BackupService(self.db, self.backups)

    def test_defaults_and_persistence(self):
        self.assertEqual(self.service.settings(), {'frequency':'daily','retention_days':30,'weekly_day':0})
        self.assertEqual(self.service.update_settings('weekly', 60, 2)['weekly_day'], 2)
        self.assertEqual(BackupService(self.db, self.backups).settings()['retention_days'], 60)

    def test_reject_invalid_settings(self):
        self.service.settings()
        for args in [('hourly',30,0), ('daily',14,0), ('daily',3651,0), ('daily',True,0), ('weekly',30,7)]:
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.service.update_settings(*args)
        self.assertEqual(self.service.settings()['retention_days'], 30)

    def test_backup_integrity_and_hash(self):
        result = self.service.run(force=True)
        self.assertEqual(result['status'], 'ok')
        saved = self.backups / result['filename']
        self.assertTrue(saved.exists())
        self.assertEqual(hashlib.sha256(saved.read_bytes()).hexdigest(), result['sha256'])
        with sqlite3.connect(saved) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
            self.assertEqual(db.execute('SELECT title FROM events').fetchone()[0], 'Test congé')
        self.assertFalse(list(self.backups.glob('*.partial')))

    def test_daily_does_not_duplicate(self):
        self.service.run(force=True)
        self.assertEqual(self.service.run()['status'], 'skipped')
        self.assertEqual(self.service.status()['count'], 1)

    def test_missing_backup_directory_fails(self):
        self.backups.rmdir()
        with self.assertRaises(FileNotFoundError):
            self.service.run(force=True)

    def test_missing_database_fails(self):
        self.db.unlink()
        with self.assertRaises(FileNotFoundError):
            self.service.run(force=True)

if __name__ == '__main__':
    unittest.main()
