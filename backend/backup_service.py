"""FullCalendar Planner 0.9.7 - moteur de sauvegarde embarquable.
À instancier UNE fois au démarrage du backend, jamais par requête.
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Event, Lock, Thread
from contextlib import closing
import hashlib
import json
import os
import re
import sqlite3
import uuid

NAME = re.compile(r'^planner-auto-(\d{8}T\d{6}Z)-[a-f0-9]{8}\.sqlite3$')
SAFETY_NAME = re.compile(r'^planner-before-restore-(\d{8}T\d{6}Z)-[a-f0-9]{8}\.sqlite3$')

class BackupService:
    def __init__(self, database='/data/planner.db', directory='/backups'):
        self.database = Path(database)
        self.directory = Path(directory)
        self.guard = Lock()
        self.stop_event = Event()
        self.worker = None
        self.last_error = None
        self.last_success = None

    def _db(self):
        if not self.database.is_file():
            raise FileNotFoundError(f'Base introuvable : {self.database}')
        return sqlite3.connect(f'file:{self.database.resolve().as_posix()}?mode=ro', uri=True, timeout=15)

    def _settings(self):
        if not self.database.is_file():
            raise FileNotFoundError(f"Base introuvable : {self.database}")
        with closing(sqlite3.connect(self.database)) as db:
            db.execute('CREATE TABLE IF NOT EXISTS backup_settings (id INTEGER PRIMARY KEY CHECK(id=1), frequency TEXT NOT NULL, retention_days INTEGER NOT NULL, weekly_day INTEGER NOT NULL)')
            db.execute('INSERT OR IGNORE INTO backup_settings VALUES (1, ?, ?, ?)', ('daily', 30, 0))
            db.commit()
            row = db.execute('SELECT frequency, retention_days, weekly_day FROM backup_settings WHERE id=1').fetchone()
        return dict(zip(('frequency', 'retention_days', 'weekly_day'), row))

    def settings(self):
        return self._settings()

    def update_settings(self, frequency, retention_days, weekly_day=0):
        if frequency not in ('daily', 'weekly') or type(retention_days) is not int or not 15 <= retention_days <= 3650 or type(weekly_day) is not int or weekly_day not in range(7):
            raise ValueError('Paramètres invalides : fréquence daily/weekly, conservation 15 à 3650 jours, jour 0 à 6')
        with closing(sqlite3.connect(self.database)) as db:
            db.execute('UPDATE backup_settings SET frequency=?, retention_days=?, weekly_day=? WHERE id=1', (frequency, retention_days, weekly_day))
            db.commit()
        return self.settings()

    def _backups(self):
        if not self.directory.is_dir():
            raise FileNotFoundError(f'Montage /backups absent : {self.directory}')
        files = []
        for path in self.directory.iterdir():
            match = NAME.fullmatch(path.name)
            if match and path.is_file():
                stamp = datetime.strptime(match.group(1), '%Y%m%dT%H%M%SZ').replace(tzinfo=timezone.utc)
                files.append((stamp, path))
        return sorted(files, reverse=True)

    def _safety_backups(self):
        if not self.directory.is_dir():
            raise FileNotFoundError(f'Montage /backups absent : {self.directory}')
        files = []
        for path in self.directory.iterdir():
            match = SAFETY_NAME.fullmatch(path.name)
            if match and path.is_file():
                stamp = datetime.strptime(match.group(1), '%Y%m%dT%H%M%SZ').replace(tzinfo=timezone.utc)
                files.append((stamp, path))
        return sorted(files, reverse=True)

    def provenance(self):
        """Historique des restaurations depuis la 0.9.9.4, hors base SQLite."""
        path = self.directory / 'planner-active-origin.json'
        if not path.is_file():
            return {'origin': 'unknown', 'source': None, 'source_date': None, 'restored_at': None}
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
            if isinstance(data, dict) and data.get('origin') == 'restored':
                return data
        except (OSError, ValueError, TypeError):
            pass
        return {'origin': 'unknown', 'source': None, 'source_date': None, 'restored_at': None}

    def _save_provenance(self, name, at):
        match = NAME.fullmatch(name) or SAFETY_NAME.fullmatch(name) if name else None
        source_date = (datetime.strptime(match.group(1), '%Y%m%dT%H%M%SZ')
                       .replace(tzinfo=timezone.utc).isoformat()) if match else None
        data = {'origin': 'restored', 'source': name or 'Fichier importé',
                'source_date': source_date, 'restored_at': at.isoformat()}
        target = self.directory / 'planner-active-origin.json'
        tmp = self.directory / ('planner-active-origin-' + uuid.uuid4().hex + '.tmp')
        try:
            tmp.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
            os.replace(tmp, target)
        finally:
            tmp.unlink(missing_ok=True)

    def status(self):
        files = self._backups()
        return {'settings': self.settings(), 'count': len(files), 'latest': files[0][0].isoformat() if files else None,
                'last_error': self.last_error, 'last_success': self.last_success, 'active_database': self.provenance()}

    def run(self, force=False):
        if not self.guard.acquire(blocking=False):
            raise RuntimeError('Sauvegarde déjà en cours')
        try:
            cfg = self.settings()
            now = datetime.now(timezone.utc)
            existing = self._backups()
            if not force and existing:
                last = existing[0][0]
                if cfg['frequency'] == 'daily' and last.date() == now.date():
                    return {'status': 'skipped', 'reason': 'déjà sauvegardé aujourd’hui'}
                if cfg['frequency'] == 'weekly':
                    week_start = (now - timedelta(days=now.weekday())).date()
                    if last.date() >= week_start or now.weekday() != cfg['weekly_day']:
                        return {'status': 'skipped', 'reason': 'hors calendrier hebdomadaire'}
            elif not force and cfg['frequency'] == 'weekly' and now.weekday() != cfg['weekly_day']:
                return {'status': 'skipped', 'reason': 'hors calendrier hebdomadaire'}
            name = 'planner-auto-' + now.strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8] + '.sqlite3'
            final = self.directory / name
            partial = self.directory / (name + '.partial')
            try:
                with closing(self._db()) as src:
                    with closing(sqlite3.connect(partial)) as dst:
                        src.backup(dst)
                with closing(sqlite3.connect(f'file:{partial.resolve().as_posix()}?mode=ro', uri=True)) as verify:
                    if verify.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                        raise RuntimeError('Sauvegarde non intègre')
                sha = hashlib.sha256(partial.read_bytes()).hexdigest()
                os.replace(partial, final)
                self.last_success = now.isoformat()
                self.last_error = None
                # Ne purger qu'après sauvegarde validée, garder la plus récente.
                backups = self._backups()
                cutoff = now - timedelta(days=cfg['retention_days'])
                for stamp, path in backups[1:]:
                    if stamp < cutoff:
                        path.unlink()
                return {'status': 'ok', 'filename': name, 'sha256': sha}
            finally:
                if partial.exists():
                    partial.unlink()
        except Exception as exc:
            self.last_error = str(exc)
            raise
        finally:
            self.guard.release()


    def list_files(self):
        return [{'name': path.name, 'date': stamp.isoformat(), 'size': path.stat().st_size, 'type': 'before_restore' if SAFETY_NAME.fullmatch(path.name) else 'automatic'} for stamp,path in sorted(self._backups() + self._safety_backups(), reverse=True)]

    def restore(self, name=None, uploaded=None):
        if not self.guard.acquire(blocking=False):
            raise RuntimeError('Une opération de sauvegarde est déjà en cours')
        import tempfile
        temporary = None
        try:
            if (name is None) == (uploaded is None):
                raise ValueError('Choisir une sauvegarde ou un fichier importé')
            if name is not None:
                matches = {path.name:path for _,path in self._backups() + self._safety_backups()}
                if name not in matches: raise ValueError('Sauvegarde introuvable')
                source = matches[name]
            else:
                if not uploaded or len(uploaded) > 20 * 1024 * 1024:
                    raise ValueError('Fichier vide ou supérieur à 20 Mo')
                with tempfile.NamedTemporaryFile(dir=self.directory, suffix='.sqlite3', delete=False) as f:
                    f.write(uploaded)
                    temporary = Path(f.name)
                source = temporary
            with closing(sqlite3.connect(f'file:{source.resolve().as_posix()}?mode=ro', uri=True)) as src:
                if src.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                    raise ValueError('Base SQLite corrompue')
                tables = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                if not {'events','settings','event_categories','school_periods','backup_settings'}.issubset(tables):
                    raise ValueError('Ce fichier ne correspond pas à une sauvegarde du planificateur')
                # Copie de secours avant toute écriture sur la base active.
                now = datetime.now(timezone.utc)
                safety = self.directory / ('planner-before-restore-' + now.strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8] + '.sqlite3')
                with closing(self._db()) as active, closing(sqlite3.connect(safety)) as backup:
                    active.backup(backup)
                with closing(sqlite3.connect(safety)) as check:
                    if check.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                        safety.unlink(missing_ok=True)
                        raise RuntimeError('Sauvegarde de sécurité invalide, restauration annulée')
                try:
                    with closing(sqlite3.connect(self.database, timeout=30)) as dest:
                        src.backup(dest)
                except Exception:
                    with closing(sqlite3.connect(safety)) as previous, closing(sqlite3.connect(self.database, timeout=30)) as dest:
                        previous.backup(dest)
                    raise
            self._save_provenance(name, datetime.now(timezone.utc))
            return {'ok':True, 'safety_backup':safety.name, 'message':'Restauration effectuée'}
        finally:
            if temporary: temporary.unlink(missing_ok=True)
            self.guard.release()
    def start(self):
        if self.worker and self.worker.is_alive():
            return
        self._settings()
        self._backups()  # Fail fast si montage absent.
        self.stop_event.clear()
        def loop():
            while not self.stop_event.is_set():
                try:
                    self.run()
                except Exception as exc:
                    self.last_error = str(exc)
                self.stop_event.wait(3600)
        self.worker = Thread(target=loop, name='planner-backup', daemon=True)
        self.worker.start()

    def stop(self):
        self.stop_event.set()
        if self.worker:
            self.worker.join(timeout=5)
