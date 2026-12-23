"""Tests supplementaires des routes HTTP du backend, sans ouvrir de port."""
import importlib
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import server


class ServerRoutesCoverage(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_dir, self.old_db = server.DATA_DIR, server.DB
        server.DATA_DIR = Path(self.tmp.name)
        server.DB = server.DATA_DIR / 'planner.db'
        server.init()

    def tearDown(self):
        server.DATA_DIR, server.DB = self.old_dir, self.old_db
        self.tmp.cleanup()

    def request(self, method, path, data=None):
        """Invoke the real routing method with an isolated request object."""
        handler = object.__new__(server.Handler)
        handler.path = path
        handler.payload = lambda: data
        result = []
        handler.send = lambda code, body: result.append((code, body))
        handler.safe(method)
        self.assertEqual(len(result), 1, f'No response for {method} {path}')
        return result[0]

    def test_health_and_unknown_route(self):
        code, result = self.request('GET', '/api/health')
        self.assertEqual(code, 200)
        self.assertTrue(result['ok'])
        self.assertEqual(self.request('GET', '/api/not-found')[0], 404)

    def test_event_create_read_update_delete(self):
        data = {'title': '  Repos  ', 'start': '2026-12-21', 'end': '2026-12-23', 'category': 'conges'}
        code, created = self.request('POST', '/api/events', data)
        self.assertEqual(code, 201)
        self.assertEqual(created['title'], 'Repos')
        self.assertEqual(self.request('GET', '/api/events')[1][0]['id'], created['id'])
        new = {**data, 'title': 'Repos modifie'}
        self.assertEqual(self.request('PUT', '/api/events/' + created['id'], new), (200, {'ok': True}))
        self.assertEqual(self.request('GET', '/api/events')[1][0]['title'], 'Repos modifie')
        self.assertEqual(self.request('DELETE', '/api/events/' + created['id']), (200, {'ok': True}))
        self.assertEqual(self.request('DELETE', '/api/events/' + created['id'])[0], 404)
        self.assertEqual(self.request('GET', '/api/events')[1], [])

    def test_event_validation_and_missing_ids(self):
        good = {'title': 'Test', 'start': '2026-12-21', 'end': '2026-12-22', 'category': 'conges'}
        for change in ({'title': ''}, {'start': 'bad'}, {'end': '2026-12-21'}, {'category': 'missing'}):
            with self.subTest(change=change):
                self.assertEqual(self.request('POST', '/api/events', {**good, **change})[0], 400)
        self.assertEqual(self.request('POST', '/api/events', [1, 2])[0], 400)
        self.assertEqual(self.request('DELETE', '/api/events/not-a-uuid')[0], 400)
        self.assertEqual(self.request('PUT', '/api/events/' + '00000000-0000-0000-0000-000000000000', good)[0], 404)

    def test_category_crud_duplicate_and_in_use(self):
        self.assertEqual(self.request('GET', '/api/categories')[0], 200)
        code, cat = self.request('POST', '/api/categories', {'name': '  Mission  ', 'color': '#ABCDEF'})
        self.assertEqual(code, 201)
        self.assertEqual(cat['color'], '#abcdef')
        cid = cat['id']
        self.assertEqual(self.request('POST', '/api/categories', {'name': 'mission', 'color': '#123456'})[0], 409)
        self.assertEqual(self.request('PUT', '/api/categories/' + cid, {'name': 'Mission 2', 'color': '#112233'})[0], 200)
        self.assertEqual(self.request('POST', '/api/events', {'title': 'Essai', 'start': '2026-12-21', 'end': '2026-12-22', 'category': cid})[0], 201)
        self.assertEqual(self.request('DELETE', '/api/categories/' + cid)[0], 409)
        self.assertEqual(self.request('GET', '/api/categories/bad id')[0], 400)
        self.assertEqual(self.request('GET', '/api/categories/unknown')[0], 404)

    def test_category_invalid_payload(self):
        for data in (None, [], {'name': '', 'color': '#123456'}, {'name': 'Valid', 'color': 'red'}):
            with self.subTest(data=data):
                self.assertEqual(self.request('POST', '/api/categories', data)[0], 400)

    def test_settings_round_trip_and_validation(self):
        settings = {'theme': 'dark', 'weekend': '#123456', 'todayBorderWidth': 2}
        self.assertEqual(self.request('PUT', '/api/settings', settings), (200, settings))
        stored = self.request('GET', '/api/settings')[1]
        for key, value in settings.items():
            self.assertEqual(stored[key], value)
        for data in (None, [], {'unknown': '#123456'}, {'theme': 'blue'},
                     {'todayBorderWidth': True}, {'weekend': 'red'}):
            with self.subTest(data=data):
                self.assertEqual(self.request('PUT', '/api/settings', data)[0], 400)

    def test_school_config_and_manual_period_routes(self):
        self.assertEqual(self.request('GET', '/api/school/config')[0], 200)
        self.assertEqual(self.request('PUT', '/api/school/config', {'zone': 'A'})[1]['zone'], 'A')
        self.assertEqual(self.request('GET', '/api/school/status')[1], {})
        data = {'zone': 'A', 'label': 'Vacances', 'start': '2026-12-21', 'end': '2027-01-03'}
        code, created = self.request('POST', '/api/school/periods', data)
        self.assertEqual(code, 201)
        self.assertEqual(len(self.request('GET', '/api/school/periods?zone=A')[1]), 1)
        self.assertEqual(self.request('PUT', '/api/school/periods/' + created['id'], {'label': 'Vacances 2'})[0], 200)
        self.assertEqual(self.request('DELETE', '/api/school/periods/' + created['id'])[0], 200)
        self.assertEqual(self.request('DELETE', '/api/school/periods/' + created['id'])[0], 404)

    def test_error_mapping(self):
        handler = object.__new__(server.Handler)
        answers = []
        handler.send = lambda code, body: answers.append((code, body))
        for exc, status in ((ValueError('bad'), 400), (RuntimeError('conflict'), 409),
                            (OSError('network'), 502), (sqlite3.OperationalError('database'), 500)):
            with self.subTest(exc=exc):
                with patch.object(handler, 'handle_api', side_effect=exc):
                    handler.safe('GET')
                self.assertEqual(answers.pop()[0], status)


if __name__ == '__main__':
    unittest.main()
