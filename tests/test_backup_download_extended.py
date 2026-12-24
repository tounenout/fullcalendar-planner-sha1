"""Tests HTTP complémentaires : validation stricte et en-têtes de téléchargement."""
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import serve
from backup_service import BackupService


@pytest.fixture
def download_server(tmp_path, monkeypatch):
    directory = tmp_path / 'backups'
    directory.mkdir()
    filename = 'planner-auto-20261224T080000Z-1234abcd.sqlite3'
    payload = b'example sqlite backup bytes'
    (directory / filename).write_bytes(payload)
    monkeypatch.setattr(serve, 'BACKUP', BackupService(tmp_path / 'unused.db', directory))
    httpd = ThreadingHTTPServer(('127.0.0.1', 0), serve.PlannerHandler)
    worker = threading.Thread(target=httpd.serve_forever, daemon=True)
    worker.start()
    try:
        yield f'<scrubbed-url-domain>}', filename, payload
    finally:
        httpd.shutdown()
        httpd.server_close()
        worker.join(timeout=5)


def test_download_response_headers_and_content(download_server):
    base, filename, payload = download_server
    with urlopen(base + '/api/backups/download?' + urlencode({'name': filename})) as response:
        assert response.status == 200
        assert response.read() == payload
        assert response.headers['Content-Type'] == 'application/octet-stream'
        assert response.headers['Content-Length'] == str(len(payload))
        assert response.headers['Cache-Control'] == 'no-store'
        assert response.headers['X-Content-Type-Options'] == 'nosniff'
        assert 'attachment' in response.headers['Content-Disposition']


@pytest.mark.parametrize('query', ['', '?name=', '?name=a&name=b'])
def test_missing_or_ambiguous_filename_returns_400(download_server, query):
    base, _, _ = download_server
    with pytest.raises(HTTPError) as error:
        urlopen(base + '/api/backups/download' + query)
    assert error.value.code == 400


def test_unknown_filename_returns_404(download_server):
    base, _, _ = download_server
    with pytest.raises(HTTPError) as error:
        urlopen(base + '/api/backups/download?name=unknown.sqlite3')
    assert error.value.code == 404
