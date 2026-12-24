"""Téléchargement des sauvegardes : contenu et refus des chemins arbitraires."""
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import serve
from backup_service import BackupService


def test_download_existing_backup_and_reject_unknown(tmp_path, monkeypatch):
    directory = tmp_path / 'backups'
    directory.mkdir()
    name = 'planner-auto-20261224T080000Z-1234abcd.sqlite3'
    content = b'SQLite test backup payload'
    (directory / name).write_bytes(content)
    (directory / 'private.txt').write_text('private')
    monkeypatch.setattr(serve, 'BACKUP', BackupService(database=str(tmp_path / 'unused.db'), directory=str(directory)))
    server = ThreadingHTTPServer(('127.0.0.1', 0), serve.PlannerHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        base = f'<scrubbed-url-domain>'
        with urlopen(base + quote(name)) as response:
            assert response.status == 200
            assert response.read() == content
            assert 'attachment' in response.headers['Content-Disposition']
        for invalid in ('private.txt', '../private.txt', 'missing.sqlite3'):
            try:
                urlopen(base + quote(invalid))
                assert False, 'Un fichier non autorisé ne doit pas être servi'
            except HTTPError as error:
                assert error.code == 404
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
