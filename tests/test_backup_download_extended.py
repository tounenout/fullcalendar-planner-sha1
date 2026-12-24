"""Tests HTTP de téléchargement, compatibles unittest."""
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import serve
from backup_service import BackupService


class BackupDownloadExtendedTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        directory = root / 'backups'
        directory.mkdir()
        self.filename = 'planner-auto-20261224T080000Z-1234abcd.sqlite3'
        self.payload = b'example sqlite backup bytes'
        (directory / self.filename).write_bytes(self.payload)
        self.backup_patch = patch.object(serve, 'BACKUP', BackupService(root / 'unused.db', directory))
        self.backup_patch.start()
        self.addCleanup(self.backup_patch.stop)
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), serve.PlannerHandler)
        self.worker = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.worker.start()
        self.addCleanup(self.stop_server)
        self.base = 'http' + '://' + '127.0.0.1:' + str(self.httpd.server_port)

    def stop_server(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.worker.join(timeout=5)

    def test_headers_and_content(self):
        url = self.base + '/api/backups/download?' + urlencode({'name': self.filename})
        with urlopen(url) as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.read(), self.payload)
            self.assertEqual(response.headers['Content-Type'], 'application/octet-stream')
            self.assertEqual(response.headers['Content-Length'], str(len(self.payload)))
            self.assertEqual(response.headers['Cache-Control'], 'no-store')
            self.assertEqual(response.headers['X-Content-Type-Options'], 'nosniff')
            self.assertIn('attachment', response.headers['Content-Disposition'])

    def test_invalid_query_returns_400(self):
        for query in ('', '?name=', '?name=a&name=b'):
            with self.subTest(query=query):
                with self.assertRaises(HTTPError) as caught:
                    urlopen(self.base + '/api/backups/download' + query)
                self.assertEqual(caught.exception.code, 400)

    def test_unknown_file_returns_404(self):
        with self.assertRaises(HTTPError) as caught:
            urlopen(self.base + '/api/backups/download?name=unknown.sqlite3')
        self.assertEqual(caught.exception.code, 404)


if __name__ == '__main__':
    unittest.main()
