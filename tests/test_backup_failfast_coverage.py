"""Tests de securite du service de sauvegarde, sans montage ni donnees reelles."""
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from backup_service import BackupService


class BackupFailFastTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.database = self.root / "planner.db"
        self.backups = self.root / "backups-absent"

    def service(self):
        return BackupService(database=str(self.database), directory=str(self.backups))

    def test_base_absente_interdit_demarrage(self):
        with self.assertRaisesRegex(FileNotFoundError, "Base introuvable"):
            self.service().start()
        self.assertFalse(self.database.exists(), "Le service ne doit pas creer une base vide")

    def test_montage_absent_interdit_demarrage(self):
        with sqlite3.connect(self.database) as db:
            db.execute("CREATE TABLE sentinel (value TEXT NOT NULL)")
            db.execute("INSERT INTO sentinel VALUES ('conserver')")
        with self.assertRaisesRegex(FileNotFoundError, "Montage /backups absent"):
            self.service().start()
        with sqlite3.connect(self.database) as db:
            self.assertEqual(db.execute("SELECT value FROM sentinel").fetchone()[0], "conserver")



if __name__ == "__main__":
    unittest.main()
