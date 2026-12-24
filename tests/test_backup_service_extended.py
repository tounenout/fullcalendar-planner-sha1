"""Tests de non-regression du moteur de sauvegarde, compatibles unittest."""
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from backup_service import BackupService


class BackupServiceExtendedTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.db_path = root / 'planner.db'
        self.backup_dir = root / 'backups'
        self.backup_dir.mkdir()
        with sqlite3.connect(self.db_path) as db:
            for table in ('events', 'settings', 'event_categories', 'school_periods'):
                db.execute(f'CREATE TABLE {table} (id INTEGER PRIMARY KEY, value TEXT)')
            db.execute("INSERT INTO events(value) VALUES ('original')")
        self.service = BackupService(self.db_path, self.backup_dir)
        self.service.settings()

    def event_value(self, path):
        with sqlite3.connect(path) as db:
            return db.execute('SELECT value FROM events').fetchone()[0]

    def test_restore_named_backup_creates_safety_copy_and_provenance(self):
        saved = self.service.run(force=True)['filename']
        with sqlite3.connect(self.db_path) as db:
            db.execute("UPDATE events SET value='modified'")
        result = self.service.restore(name=saved)
        self.assertTrue(result['ok'])
        self.assertEqual(self.event_value(self.db_path), 'original')
        safety = self.backup_dir / result['safety_backup']
        self.assertTrue(safety.is_file())
        self.assertEqual(self.event_value(safety), 'modified')
        origin = self.service.provenance()
        self.assertEqual(origin['origin'], 'restored')
        self.assertEqual(origin['source'], saved)
        self.assertIsNotNone(origin['source_date'])
        self.assertTrue(any(item['type'] == 'before_restore' for item in self.service.list_files()))

    def test_uploaded_restore_and_invalid_inputs(self):
        uploaded = self.db_path.read_bytes()
        with sqlite3.connect(self.db_path) as db:
            db.execute("UPDATE events SET value='changed'")
        self.assertTrue(self.service.restore(uploaded=uploaded)['ok'])
        self.assertEqual(self.event_value(self.db_path), 'original')
        self.assertEqual(self.service.provenance()['source'], 'Fichier importé')
        for kwargs in ({}, {'name': 'missing.sqlite3'}, {'uploaded': b''},
                       {'uploaded': b'not a sqlite database'},
                       {'name': 'missing.sqlite3', 'uploaded': b'data'}):
            with self.subTest(kwargs=kwargs):
                with self.assertRaises((ValueError, sqlite3.DatabaseError)):
                    self.service.restore(**kwargs)
        self.assertEqual(self.event_value(self.db_path), 'original')

    def test_wrong_schema_rejected(self):
        other = self.backup_dir / 'unrelated.sqlite3'
        with sqlite3.connect(other) as db:
            db.execute('CREATE TABLE unrelated (id INTEGER)')
        with self.assertRaisesRegex(ValueError, 'planificateur'):
            self.service.restore(uploaded=other.read_bytes())
        self.assertEqual(self.event_value(self.db_path), 'original')

    def test_concurrent_operations_and_lock_release(self):
        self.service.guard.acquire()
        try:
            with self.assertRaises(RuntimeError):
                self.service.run(force=True)
            with self.assertRaises(RuntimeError):
                self.service.restore(uploaded=b'anything')
        finally:
            self.service.guard.release()
        with self.assertRaises(ValueError):
            self.service.restore(name='not-found')
        self.assertEqual(self.service.run(force=True)['status'], 'ok')

    def test_weekly_schedule_and_forced_backup(self):
        tomorrow = (datetime.now(timezone.utc).weekday() + 1) % 7
        self.service.update_settings('weekly', 30, tomorrow)
        self.assertEqual(self.service.run()['status'], 'skipped')
        self.assertEqual(self.service.status()['count'], 0)
        self.assertEqual(self.service.run(force=True)['status'], 'ok')

    def test_retention_removes_old_backups(self):
        old = datetime.now(timezone.utc) - timedelta(days=90)
        for index in range(2):
            stamp = (old - timedelta(days=index)).strftime('%Y%m%dT%H%M%SZ')
            (self.backup_dir / f'planner-auto-{stamp}-{index:08x}.sqlite3').write_bytes(b'old')
        result = self.service.run(force=True)
        self.assertTrue((self.backup_dir / result['filename']).exists())
        self.assertEqual(len(self.service.list_files()), 1)

    def test_missing_db_and_provenance_fallback(self):
        self.assertEqual(self.service.provenance()['origin'], 'unknown')
        (self.backup_dir / 'planner-active-origin.json').write_text('{invalid', encoding='utf-8')
        self.assertEqual(self.service.provenance()['origin'], 'unknown')
        self.db_path.unlink()
        with self.assertRaises(FileNotFoundError):
            self.service.settings()
        with self.assertRaises(FileNotFoundError):
            self.service.run(force=True)
        self.assertIsNotNone(self.service.last_error)


if __name__ == '__main__':
    unittest.main()
