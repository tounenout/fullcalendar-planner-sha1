"""Tests de non-régression des sauvegardes et restaurations SQLite."""
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from backup_service import BackupService


@pytest.fixture
def setup_backup(tmp_path):
    db_path = tmp_path / 'planner.db'
    backup_dir = tmp_path / 'backups'
    backup_dir.mkdir()
    with sqlite3.connect(db_path) as db:
        for table in ('events', 'settings', 'event_categories', 'school_periods'):
            db.execute(f'CREATE TABLE {table} (id INTEGER PRIMARY KEY, value TEXT)')
        db.execute("INSERT INTO events(value) VALUES ('original')")
    service = BackupService(db_path, backup_dir)
    service.settings()
    return service, db_path, backup_dir


def event_value(path):
    with sqlite3.connect(path) as db:
        return db.execute('SELECT value FROM events').fetchone()[0]


def test_restore_named_backup_creates_safety_copy_and_provenance(setup_backup):
    service, db_path, backup_dir = setup_backup
    saved = service.run(force=True)['filename']
    with sqlite3.connect(db_path) as db:
        db.execute("UPDATE events SET value='modified'")
    result = service.restore(name=saved)
    assert result['ok'] is True
    assert event_value(db_path) == 'original'
    safety = backup_dir / result['safety_backup']
    assert safety.is_file()
    assert event_value(safety) == 'modified'
    origin = service.provenance()
    assert origin['origin'] == 'restored'
    assert origin['source'] == saved
    assert origin['source_date'] is not None
    assert any(item['type'] == 'before_restore' for item in service.list_files())


def test_restore_uploaded_sqlite_and_reject_invalid_inputs(setup_backup):
    service, db_path, backup_dir = setup_backup
    uploaded = db_path.read_bytes()
    with sqlite3.connect(db_path) as db:
        db.execute("UPDATE events SET value='changed'")
    assert service.restore(uploaded=uploaded)['ok'] is True
    assert event_value(db_path) == 'original'
    assert service.provenance()['source'] == 'Fichier importé'
    assert not list(backup_dir.glob('tmp*.sqlite3'))
    for kwargs in ({}, {'name': 'missing.sqlite3'}, {'uploaded': b''},
                   {'uploaded': b'not a sqlite database'},
                   {'name': 'missing.sqlite3', 'uploaded': b'data'}):
        with pytest.raises((ValueError, sqlite3.DatabaseError)):
            service.restore(**kwargs)
    assert event_value(db_path) == 'original'


def test_restore_rejects_wrong_schema_without_touching_active_db(setup_backup):
    service, db_path, _ = setup_backup
    with sqlite3.connect(':memory:') as db:
        db.execute('CREATE TABLE unrelated (id INTEGER)')
        payload = db.serialize()
    with pytest.raises(ValueError, match='planificateur'):
        service.restore(uploaded=payload)
    assert event_value(db_path) == 'original'


def test_lock_released_after_failed_operations(setup_backup):
    service, _, _ = setup_backup
    service.guard.acquire()
    try:
        with pytest.raises(RuntimeError, match='déjà en cours'):
            service.run(force=True)
        with pytest.raises(RuntimeError, match='déjà en cours'):
            service.restore(uploaded=b'anything')
    finally:
        service.guard.release()
    with pytest.raises(ValueError):
        service.restore(name='not-found')
    assert service.run(force=True)['status'] == 'ok'


def test_weekly_schedule_skips_outside_configured_day(setup_backup):
    service, _, _ = setup_backup
    tomorrow = (datetime.now(timezone.utc).weekday() + 1) % 7
    service.update_settings('weekly', 30, tomorrow)
    result = service.run()
    assert result['status'] == 'skipped'
    assert service.status()['count'] == 0
    assert service.run(force=True)['status'] == 'ok'


def test_retention_preserves_latest_and_removes_old_backups(setup_backup):
    service, _, backup_dir = setup_backup
    old = datetime.now(timezone.utc) - timedelta(days=90)
    for index in range(2):
        stamp = (old - timedelta(days=index)).strftime('%Y%m%dT%H%M%SZ')
        (backup_dir / f'planner-auto-{stamp}-{index:08x}.sqlite3').write_bytes(b'old')
    result = service.run(force=True)
    assert (backup_dir / result['filename']).exists()
    assert len(service.list_files()) == 1


def test_missing_database_and_provenance_fallback(setup_backup):
    service, db_path, backup_dir = setup_backup
    assert service.provenance()['origin'] == 'unknown'
    (backup_dir / 'planner-active-origin.json').write_text('{invalid', encoding='utf-8')
    assert service.provenance()['origin'] == 'unknown'
    db_path.unlink()
    with pytest.raises(FileNotFoundError):
        service.settings()
    with pytest.raises(FileNotFoundError):
        service.run(force=True)
    assert service.last_error is not None
