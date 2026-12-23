"""SQLite persistence for the consolidated school calendar UI."""
import json
import re

DEFAULT={'zones':['B'],'base':'#b8b778','priority':['holiday','weekend','school']}
DAY_KINDS=('holiday','weekend','school')

def init(db):
    db.execute('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY,value TEXT NOT NULL)')
    db.execute('CREATE TABLE IF NOT EXISTS school_preferences (id INTEGER PRIMARY KEY CHECK(id=1), zones TEXT NOT NULL, base TEXT NOT NULL)')
    db.execute('INSERT OR IGNORE INTO school_preferences VALUES (1,?,?)',(json.dumps(DEFAULT['zones']),DEFAULT['base']))

def read(db):
    init(db)
    row=db.execute('SELECT zones,base FROM school_preferences WHERE id=1').fetchone()
    setting=db.execute("SELECT value FROM settings WHERE key='dayPriority'").fetchone()
    priority=json.loads(setting['value']) if setting else list(DAY_KINDS)
    if not isinstance(priority,list) or len(priority)!=3 or set(priority)!=set(DAY_KINDS):priority=list(DAY_KINDS)
    return {'zones':json.loads(row['zones']),'base':row['base'],'priority':priority}

def write(db,payload):
    if not isinstance(payload,dict):raise ValueError('Paramètres scolaires invalides')
    zones=payload.get('zones');base=payload.get('base')
    if not isinstance(zones,list) or len(zones)>3 or any(z not in ('A','B','C') for z in zones) or len(zones)!=len(set(zones)):
        raise ValueError('Sélection de zones invalide')
    if not isinstance(base,str) or not re.fullmatch(r'#[0-9a-fA-F]{6}',base):raise ValueError('Couleur invalide')
    priority=payload.get('priority',list(DAY_KINDS))
    if not isinstance(priority,list) or len(priority)!=3 or set(priority)!=set(DAY_KINDS):raise ValueError('Priorités invalides')
    init(db)
    db.execute("INSERT INTO settings(key,value) VALUES ('dayPriority',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",(json.dumps(priority),))
    db.execute('UPDATE school_preferences SET zones=?,base=? WHERE id=1',(json.dumps(zones),base.lower()))
    return read(db)
