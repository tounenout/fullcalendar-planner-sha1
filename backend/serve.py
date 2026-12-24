"""Point d'entrée HTTP : ajoute le téléchargement sécurisé des sauvegardes existantes."""
import os
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
from urllib.parse import quote
from pathlib import Path
from server import Handler, BACKUP, RESTORE_LOCK, init

class PlannerHandler(Handler):
    def do_GET(self):
        if urlsplit(self.path).path != '/api/backups/download':
            return super().do_GET()
        try:
            names = parse_qs(urlsplit(self.path).query).get('name', [])
            if len(names) != 1:
                return self.send(400, {'error':'Nom de sauvegarde invalide'})
            with RESTORE_LOCK:
                # Liste blanche : seuls les fichiers que l'application sait restaurer sont téléchargeables.
                allowed = {item['name'] for item in BACKUP.list_files()}
                name = names[0]
                if name not in allowed:
                    return self.send(404, {'error':'Sauvegarde introuvable'})
                path = BACKUP.directory / name
                if not path.is_file() or path.is_symlink() or path.resolve().parent != BACKUP.directory.resolve():
                    return self.send(404, {'error':'Sauvegarde introuvable'})
                with path.open('rb') as source:
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/octet-stream')
                    self.send_header('Content-Disposition', "attachment; filename*=UTF-8''" + quote(name))
                    self.send_header('Content-Length', str(path.stat().st_size))
                    self.send_header('Cache-Control', 'no-store')
                    self.send_header('X-Content-Type-Options', 'nosniff')
                    self.end_headers()
                    while chunk := source.read(65536):
                        self.wfile.write(chunk)
        except (OSError, ValueError) as exc:
            # Une réponse JSON n'est possible que si les en-têtes binaires n'ont pas été envoyés.
            if not getattr(self, '_headers_buffer', None):
                self.log_error('Erreur téléchargement : %s', exc)
            else:
                return self.send(500, {'error':'Téléchargement impossible'})

if __name__ == '__main__':
    init()
    server = ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '80'))), PlannerHandler)
    BACKUP.start()
    print('FullCalendar Planner test ready', flush=True)
    try:
        server.serve_forever()
    finally:
        BACKUP.stop()
        server.server_close()
