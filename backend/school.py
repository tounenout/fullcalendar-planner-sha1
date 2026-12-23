"""Official school calendar: HTTPS ICS per zone, SQLite cache and manual overrides."""
import hashlib
import json
import re
from datetime import date, datetime, timezone
from urllib.request import Request, urlopen

ZONES = ('A', 'B', 'C')
BASE = 'https://fr.ftp.opendatasoft.com/openscol/fr-en-calendrier-scolaire/Zone-{}.ics'
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def valid_date(value):
    if not isinstance(value, str) or not DATE.fullmatch(value):
        raise ValueError('Date attendue au format AAAA-MM-JJ')
    return date.fromisoformat(value)


def init_school(db):
    db.execute('''CREATE TABLE IF NOT EXISTS school_periods (
      id TEXT PRIMARY KEY, zone TEXT NOT NULL, label TEXT NOT NULL,
      start TEXT NOT NULL, end TEXT NOT NULL, source TEXT NOT NULL
    )''')
    db.execute('''CREATE TABLE IF NOT EXISTS school_sync (
      zone TEXT PRIMARY KEY, synced_at TEXT NOT NULL
    )''')
    db.execute('''CREATE TABLE IF NOT EXISTS school_config (
      key TEXT PRIMARY KEY, value TEXT NOT NULL
    )''')
    db.execute("INSERT OR IGNORE INTO school_config VALUES ('zone','B')")
    db.execute("INSERT OR IGNORE INTO school_config VALUES ('auto','true')")


def config(db):
    return {r['key']: json.loads(r['value']) if r['key']=='auto' else r['value']
            for r in db.execute('SELECT key,value FROM school_config')}


def set_config(db, data):
    if not isinstance(data, dict): raise ValueError('Objet JSON attendu')
    if 'zone' in data:
        if data['zone'] not in ZONES: raise ValueError('Zone inconnue')
        db.execute("UPDATE school_config SET value=? WHERE key='zone'", (data['zone'],))
    if 'auto' in data:
        if type(data['auto']) is not bool: raise ValueError('Valeur auto invalide')
        db.execute("UPDATE school_config SET value=? WHERE key='auto'", (json.dumps(data['auto']),))
    return config(db)


def parse_ics(text, zone):
    # Unfold RFC5545 continuation lines; parse all-day DTSTART/DTEND.
    lines=[]
    for line in text.replace('\r\n','\n').split('\n'):
        if line.startswith((' ', '\t')) and lines: lines[-1] += line[1:]
        else: lines.append(line)
    events=[]; event=None
    for line in lines:
        if line == 'BEGIN:VEVENT': event={}
        elif line == 'END:VEVENT':
            if event:
                raw_start=event.get('DTSTART','')[:8]
                raw_end=event.get('DTEND','')[:8]
                try:
                    start=date.fromisoformat(f'{raw_start[:4]}-{raw_start[4:6]}-{raw_start[6:8]}')
                    end=date.fromisoformat(f'{raw_end[:4]}-{raw_end[4:6]}-{raw_end[6:8]}')
                except ValueError: event=None; continue
                if end>start and (end-start).days<=120:
                    label=event.get('SUMMARY','Vacances scolaires').replace('\\,',',').replace('\\n',' ').strip()[:100]
                    uid=event.get('UID', f'{zone}-{start}-{end}-{label}')
                    key=hashlib.sha256(f'{zone}:{uid}'.encode()).hexdigest()[:24]
                    events.append((key,zone,label,start.isoformat(),end.isoformat(),'official'))
            event=None
        elif event is not None and ':' in line:
            key,value=line.split(':',1)
            key=key.split(';',1)[0].upper()
            if key in ('DTSTART','DTEND','SUMMARY','UID'): event[key]=value
    if not events: raise ValueError('Aucune période valide dans le calendrier officiel')
    # teacher_period_filter_v081 : exclusion des événements réservés aux enseignants
    events=[e for e in events if not re.search(r'pr[eé][ -]?rentr[eé]e|enseignants?|professeurs?',e[2],re.I)]
    return events


def sync(db, zone):
    if zone not in ZONES: raise ValueError('Zone inconnue')
    url=BASE.format(zone)
    req=Request(url,headers={'User-Agent':'FullCalendarPlanner/0.7 (+calendar synchronization)'})
    with urlopen(req,timeout=15) as response:
        payload=response.read(2_000_001)
    if len(payload)>2_000_000: raise ValueError('Calendrier distant trop volumineux')
    periods=parse_ics(payload.decode('utf-8-sig'),zone)
    # No deletion or mutation before the entire remote feed has been validated.
    db.execute('DELETE FROM school_periods WHERE zone=? AND source=?',(zone,'official'))
    db.executemany('INSERT INTO school_periods VALUES (?,?,?,?,?,?)',periods)
    now=datetime.now(timezone.utc).isoformat()
    db.execute('INSERT INTO school_sync VALUES (?,?) ON CONFLICT(zone) DO UPDATE SET synced_at=excluded.synced_at',(zone,now))
    return {'zone':zone,'count':len(periods),'synced_at':now}


def periods(db, zone):
    if zone not in ZONES: raise ValueError('Zone inconnue')
    return [dict(r) for r in db.execute('SELECT * FROM school_periods WHERE zone=? ORDER BY start,source,id',(zone,))]


def status(db):
    return {r['zone']:r['synced_at'] for r in db.execute('SELECT * FROM school_sync')}


def add_manual(db, data):
    if not isinstance(data,dict): raise ValueError('Objet JSON attendu')
    zone=data.get('zone');label=data.get('label');start=data.get('start');end=data.get('end')
    if zone not in ZONES: raise ValueError('Zone inconnue')
    if not isinstance(label,str) or not 1<=len(label.strip())<=100: raise ValueError('Nom invalide')
    if valid_date(end)<=valid_date(start): raise ValueError('Fin exclusive après le début obligatoire')
    import uuid
    ident='manual_'+uuid.uuid4().hex
    db.execute('INSERT INTO school_periods VALUES (?,?,?,?,?,?)',(ident,zone,label.strip(),start,end,'manual'))
    return {'id':ident,'zone':zone,'label':label.strip(),'start':start,'end':end,'source':'manual'}


def update_manual(db, ident, data):
    if not ident.startswith('manual_'): raise ValueError('Période officielle non modifiable')
    existing=db.execute('SELECT * FROM school_periods WHERE id=? AND source=?',(ident,'manual')).fetchone()
    if not existing: raise ValueError('Période introuvable')
    data=dict(data);data['zone']=data.get('zone',existing['zone'])
    data['label']=data.get('label',existing['label'])
    data['start']=data.get('start',existing['start'])
    data['end']=data.get('end',existing['end'])
    if valid_date(data['end'])<=valid_date(data['start']): raise ValueError('Dates invalides')
    if data['zone'] not in ZONES or not isinstance(data['label'],str) or not 1<=len(data['label'].strip())<=100: raise ValueError('Période invalide')
    db.execute('UPDATE school_periods SET zone=?,label=?,start=?,end=? WHERE id=?',(data['zone'],data['label'].strip(),data['start'],data['end'],ident))
    return {'ok':True}
