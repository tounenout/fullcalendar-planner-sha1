"""Tests supplementaires des reglages atomiques et routes sauvegarde."""
import copy
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import server


class SettingsAllCoverage(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_dir, self.old_db = server.DATA_DIR, server.DB
        server.DATA_DIR = Path(self.tmp.name)
        server.DB = server.DATA_DIR / 'planner.db'
        server.init()

    def tearDown(self):
        server.DATA_DIR, server.DB = self.old_dir, self.old_db
        self.tmp.cleanup()

    def call(self, method, path, payload=None):
        handler = object.__new__(server.Handler)
        handler.path = path
        handler.payload = lambda: payload
        results = []
        handler.send = lambda status, data: results.append((status, data))
        handler.safe(method)
        self.assertEqual(len(results), 1)
        return results[0]

    def valid(self):
        return {
            'settings': {'theme': 'dark', 'todayBorderColor': '#123456',
                         'todayBorderWidth': 2, 'weekend': '#abcdef', 'holiday': '#fedcba'},
            'categories': [
                {'id': 'conges', 'name': 'Conges', 'color': '#123456'},
                {'id': 'rtt', 'name': 'RTT', 'color': '#abcdef'},
            ],
            'backup': {'frequency': 'weekly', 'retention_days': 30, 'weekly_day': 2},
        }

    def test_bulk_settings_persist_categories_and_backup(self):
        self.assertEqual(self.call('PUT', '/api/settings/all', self.valid()), (200, {'ok': True}))
        with server.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM event_categories').fetchone()[0], 2)
            self.assertEqual(db.execute('SELECT frequency,retention_days,weekly_day FROM backup_settings').fetchone()[:],
                             ('weekly', 30, 2))
        self.assertEqual(self.call('GET', '/api/settings')[1]['theme'], 'dark')
        self.assertEqual(self.call('GET', '/api/categories')[1][0]['id'], 'conges')

    def test_bulk_settings_invalid_payload_does_not_write(self):
        original = self.valid()
        variants = []
        for key, value in [('theme', 'invalid'), ('todayBorderWidth', True), ('weekend', 'red')]:
            candidate = copy.deepcopy(original)
            candidate['settings'][key] = value
            variants.append(candidate)
        for key, value in [('frequency', 'monthly'), ('retention_days', 0), ('weekly_day', 9)]:
            candidate = copy.deepcopy(original)
            candidate['backup'][key] = value
            variants.append(candidate)
        for cats in ([], [{'id': 'bad id', 'name': 'Bad', 'color': '#123456'}],
                     [{'id': 'same', 'name': 'X', 'color': '#123456'},
                      {'id': 'same', 'name': 'Y', 'color': '#123456'}]):
            candidate = copy.deepcopy(original)
            candidate['categories'] = cats
            variants.append(candidate)
        for candidate in variants:
            with self.subTest(candidate=candidate):
                self.assertEqual(self.call('PUT', '/api/settings/all', candidate)[0], 400)
                self.assertEqual(self.call('GET', '/api/settings')[1], {})

    def test_bulk_settings_rejects_deletion_of_used_category(self):
        data = {'title': 'Repos', 'start': '2026-12-21', 'end': '2026-12-22', 'category': 'autre'}
        self.assertEqual(self.call('POST', '/api/events', data)[0], 201)
        self.assertEqual(self.call('PUT', '/api/settings/all', self.valid())[0], 400)
        self.assertEqual(len(self.call('GET', '/api/categories')[1]), 4)

    def test_bulk_settings_can_exchange_names(self):
        self.assertEqual(self.call('PUT', '/api/settings/all', self.valid())[0], 200)
        swapped = self.valid()
        swapped['categories'][0]['name'] = 'RTT'
        swapped['categories'][1]['name'] = 'Conges'
        self.assertEqual(self.call('PUT', '/api/settings/all', swapped)[0], 200)
        names = {item['id']: item['name'] for item in self.call('GET', '/api/categories')[1]}
        self.assertEqual(names, {'conges': 'RTT', 'rtt': 'Conges'})

    def test_backup_api_methods_and_validation(self):
        settings = {'frequency': 'daily', 'retention_days': 30, 'weekly_day': 1}
        with patch.object(server.BACKUP, 'status', return_value={'ok': True}) as status, \
             patch.object(server.BACKUP, 'update_settings', return_value={'saved': True}) as update, \
             patch.object(server.BACKUP, 'run', return_value={'done': True}) as run:
            self.assertEqual(self.call('GET', '/api/backups'), (200, {'ok': True}))
            self.assertEqual(self.call('PUT', '/api/backups', settings), (200, {'saved': True}))
            update.assert_called_once_with(**settings)
            self.assertEqual(self.call('POST', '/api/backups'), (200, {'done': True}))
            run.assert_called_once_with(force=True)
            self.assertEqual(self.call('DELETE', '/api/backups')[0], 405)
            for bad in (None, [], {'frequency': 'daily'}):
                self.assertEqual(self.call('PUT', '/api/backups', bad)[0], 400)
            status.assert_called_once()


if __name__ == '__main__':
    unittest.main()
