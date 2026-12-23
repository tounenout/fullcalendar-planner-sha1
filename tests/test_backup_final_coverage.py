"""Tests de sauvegarde sur fichiers temporaires, sans TrueNAS ni réseau."""
import hashlib
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from backup_service import BackupService


class BackupFinalCoverage(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.dbpath = self.root / 'planner.db'
        self.directory = self.root / 'backups'
        self.directory.mkdir()
        with sqlite3.connect(self.dbpath) as db:
            db.execute('CREATE TABLE entries (value TEXT NOT NULL)')
            db.execute("INSERT INTO entries VALUES ('conserver')")
        self.service = BackupService(database=str(self.dbpath), directory=str(self.directory))

    def backup_files(self):
        return list(self.directory.glob('planner-auto-*.sqlite3'))

    def test_creation_integrite_hash_et_statut(self):
        result = self.service.run(force=True)
        self.assertEqual(result['status'], 'ok')
        saved = self.directory / result['filename']
        self.assertTrue(saved.is_file())
        self.assertEqual(result['sha256'], hashlib.sha256(saved.read_bytes()).hexdigest())
        with sqlite3.connect(saved) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
            self.assertEqual(db.execute('SELECT value FROM entries').fetchone()[0], 'conserver')
        self.assertEqual(self.service.status()['count'], 1)
        self.assertIsNotNone(self.service.last_success)
        self.assertEqual(self.service.last_error, None)
        self.assertEqual(list(self.directory.glob('*.partial')), [])

    def test_planification_quotidienne_evite_doublon(self):
        self.assertEqual(self.service.run(force=True)['status'], 'ok')
        self.assertEqual(self.service.run()['status'], 'skipped')
        self.assertEqual(len(self.backup_files()), 1)

    def test_retention_purge_ancien_et_conserve_recent(self):
        now = datetime.now(timezone.utc)
        def named(days, suffix):
            stamp = (now - timedelta(days=days)).strftime('%Y%m%dT%H%M%SZ')
            path = self.directory / f'planner-auto-{stamp}-{suffix}.sqlite3'
            path.write_bytes(b'ancienne sauvegarde de test')
            return path
        old = named(40, 'abcdef01')
        recent = named(2, 'abcdef02')
        result = self.service.run(force=True)
        self.assertEqual(result['status'], 'ok')
        self.assertFalse(old.exists())
        self.assertTrue(recent.exists())
        self.assertEqual(len(self.backup_files()), 2)

    def test_conflit_verrou_et_liberation(self):
        self.service.guard.acquire()
        try:
            with self.assertRaisesRegex(RuntimeError, 'déjà en cours'):
                self.service.run(force=True)
        finally:
            self.service.guard.release()
        self.assertEqual(self.service.run(force=True)['status'], 'ok')

    def test_erreur_sauvegarde_ne_laissant_pas_de_fichier_partiel(self):
        with patch.object(self.service, '_db', side_effect=OSError('panne simulée')):
            with self.assertRaisesRegex(OSError, 'panne simulée'):
                self.service.run(force=True)
        self.assertIn('panne simulée', self.service.last_error)
        self.assertEqual(list(self.directory.iterdir()), [])
        self.assertEqual(self.service.run(force=True)['status'], 'ok')
        self.assertIsNone(self.service.last_error)

    def test_configuration_et_validation(self):
        self.assertEqual(self.service.settings()['retention_days'], 30)
        result = self.service.update_settings('weekly', 45, 4)
        self.assertEqual(result, {'frequency': 'weekly', 'retention_days': 45, 'weekly_day': 4})
        for values in [('monthly', 30, 0), ('daily', 14, 0), ('daily', 3651, 0),
                       ('daily', True, 0), ('weekly', 30, 7), ('weekly', 30, True)]:
            with self.subTest(values=values), self.assertRaises(ValueError):
                self.service.update_settings(*values)
        self.assertEqual(self.service.settings(), result)

    def test_fichiers_non_conformes_ignores(self):
        (self.directory / 'notes.txt').write_text('ne pas supprimer')
        (self.directory / 'planner-auto-20200101T000000Z-abcdef01.sqlite3.partial').write_text('partiel')
        self.assertEqual(self.service.status()['count'], 0)
        self.assertEqual(self.service.run(force=True)['status'], 'ok')
        self.assertTrue((self.directory / 'notes.txt').exists())
        self.assertTrue((self.directory / 'planner-auto-20200101T000000Z-abcdef01.sqlite3.partial').exists())


if __name__ == '__main__':
    unittest.main()
