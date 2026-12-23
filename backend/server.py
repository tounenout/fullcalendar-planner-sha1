"""FullCalendar Planner 1.1.1 - SQLite API + official school holidays."""
import json
import os
import re
import sqlite3
import uuid
from threading import RLock
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from urllib.error import URLError
from school import init_school, config as school_config, set_config as set_school_config
import school_preferences as schoolprefs
from school import periods as school_periods, sync as school_sync, status as school_status
from school import add_manual, update_manual, ZONES
from backup_service import BackupService
BACKUP = BackupService(database=os.environ.get("PLANNER_DB", "/data/planner.db"), directory=os.environ.get("BACKUP_DIR", "/backups"))

DATA_DIR=Path(os.environ.get('DATA_DIR','/data'))
STATIC_DIR=Path(os.environ.get('STATIC_DIR','/app/dist'))
DB=DATA_DIR/'planner.db'
HEX=re.compile(r'^#[0-9a-fA-F]{6}$')
DEFAULT_TYPES=[('conges','Congés','#267d55',0),('rtt','RTT','#2563eb',1),('vacances','Vacances personnelles','#ba5b16',2),('autre','Autre','#8256c5',3)]
SETTINGS={'weekend','holiday','school','theme','todayBorderColor','todayBorderWidth','conges','rtt','vacances','autre'}

def connect():
    db=sqlite3.connect(DB,timeout=10)
    db.row_factory=sqlite3.Row
    db.execute('PRAGMA busy_timeout=10000')
    return db

def init():
    DATA_DIR.mkdir(parents=True,exist_ok=True)
    with connect() as db:
        db.execute('CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY,title TEXT NOT NULL,start TEXT NOT NULL,end TEXT NOT NULL,category TEXT NOT NULL,color TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY,value TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS event_categories (id TEXT PRIMARY KEY,name TEXT NOT NULL COLLATE NOCASE UNIQUE,color TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0)')
        if db.execute('SELECT COUNT(*) FROM event_categories').fetchone()[0]==0:
            db.executemany('INSERT INTO event_categories VALUES (?,?,?,?)',DEFAULT_TYPES)
        for row in db.execute('SELECT DISTINCT category FROM events'):
            cid=row['category']
            if re.fullmatch(r'[a-z0-9_-]{1,48}',cid or ''):
                db.execute('INSERT OR IGNORE INTO event_categories VALUES (?,?,?,?)',(cid,cid,'#8256c5',100))
        init_school(db)

def validate_date(v):
    if not isinstance(v,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',v):raise ValueError('Date invalide')
    return date.fromisoformat(v)

def event_values(db,data):
    if not isinstance(data,dict):raise ValueError('Objet JSON attendu')
    title,start,end,category=(data.get(k) for k in ('title','start','end','category'))
    if not isinstance(title,str) or not 1<=len(title.strip())<=80:raise ValueError('Titre invalide')
    if validate_date(end)<=validate_date(start):raise ValueError('Dates invalides')
    row=db.execute('SELECT color FROM event_categories WHERE id=?',(category,)).fetchone() if isinstance(category,str) else None
    if not row:raise ValueError('Type inconnu')
    return title.strip(),start,end,category,row['color']

def category_values(data):
    if not isinstance(data,dict):raise ValueError('Objet JSON attendu')
    name,color=data.get('name'),data.get('color')
    if not isinstance(name,str) or not 1<=len(name.strip())<=40:raise ValueError('Nom invalide')
    if not isinstance(color,str) or not HEX.fullmatch(color):raise ValueError('Couleur invalide')
    return name.strip(),color.lower()

RESTORE_LOCK = RLock()
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(STATIC_DIR),**kwargs)
    def send(self,code,obj):
        body=json.dumps(obj,ensure_ascii=False).encode()
        self.send_response(code)
        for k,v in [('Content-Type','application/json; charset=utf-8'),('Content-Length',str(len(body))),('Cache-Control','no-store'),('X-Content-Type-Options','nosniff')]:self.send_header(k,v)
        self.end_headers();self.wfile.write(body)
    def payload(self):
        try:length=int(self.headers.get('Content-Length','-1'))
        except ValueError:raise ValueError('Content-Length invalide')
        if length<0 or length>16384:raise ValueError('JSON trop volumineux')
        try:return json.loads(self.rfile.read(length))
        except (ValueError,UnicodeDecodeError):raise ValueError('JSON invalide')
    def handle_api(self,method):
        path=urlsplit(self.path).path
        query=parse_qs(urlsplit(self.path).query)
        if path == '/api/backups':
            if method == 'GET': return self.send(200, BACKUP.status())
            if method == 'PUT':
                data = self.payload()
                if not isinstance(data, dict): raise ValueError('Objet JSON attendu')
                if set(data) != {'frequency', 'retention_days', 'weekly_day'}: raise ValueError('Paramètres de sauvegarde invalides')
                return self.send(200, BACKUP.update_settings(**data))
            if method == 'POST':
                return self.send(200, BACKUP.run(force=True))
            return self.send(405, {'error':'Méthode interdite'})
        if path == '/api/backups/files' and method == 'GET':
            return self.send(200, BACKUP.list_files())
        if path == '/api/backups/restore' and method == 'POST':
            data = self.payload()
            if not isinstance(data,dict) or set(data) != {'name'} or not isinstance(data['name'],str):
                raise ValueError('Nom de sauvegarde invalide')
            with RESTORE_LOCK:
                return self.send(200, BACKUP.restore(name=data['name']))
        if path == '/api/backups/import' and method == 'POST':
            try: length = int(self.headers.get('Content-Length','-1'))
            except ValueError: raise ValueError('Taille invalide')
            if not 0 < length <= 20 * 1024 * 1024: raise ValueError('Fichier supérieur à 20 Mo ou vide')
            if self.headers.get('Content-Type','') != 'application/octet-stream':
                raise ValueError('Type de fichier invalide')
            content = self.rfile.read(length)
            if len(content) != length: raise ValueError('Fichier incomplet')
            with RESTORE_LOCK:
                return self.send(200, BACKUP.restore(uploaded=content))
        with connect() as db:
            if path == '/api/school/preferences':
                if method == 'GET': return self.send(200,schoolprefs.read(db))
                if method == 'PUT': return self.send(200,schoolprefs.write(db,self.payload()))

            if path=='/api/health' and method=='GET':return self.send(200,{'ok':True,'version':'1.1.1'})
            if path=='/api/school/config':
                if method=='GET':return self.send(200,school_config(db))
                if method=='PUT':return self.send(200,set_school_config(db,self.payload()))
            if path=='/api/school/status' and method=='GET':return self.send(200,school_status(db))
            if path=='/api/school/periods':
                if method=='GET':
                  zone=query.get('zone',[school_config(db)['zone']])[0]
                  return self.send(200,school_periods(db,zone))
                if method=='POST':return self.send(201,add_manual(db,self.payload()))
            if path.startswith('/api/school/periods/'):
                ident=path.rsplit('/',1)[1]
                if method=='PUT':return self.send(200,update_manual(db,ident,self.payload()))
                if method=='DELETE':
                  cur=db.execute('DELETE FROM school_periods WHERE id=? AND source=?',(ident,'manual'))
                  return self.send(200,{'ok':bool(cur.rowcount)}) if cur.rowcount else self.send(404,{'error':'Période manuelle introuvable'})
            if path=='/api/school/sync' and method=='POST':
                data=self.payload();zone=data.get('zone') if isinstance(data,dict) else None
                return self.send(200,school_sync(db,zone))
            if path=='/api/categories':
                if method=='GET':
                  rows=db.execute('SELECT c.*,(SELECT COUNT(*) FROM events e WHERE e.category=c.id) AS usage_count FROM event_categories c ORDER BY position,name')
                  return self.send(200,[dict(x) for x in rows])
                if method=='POST':
                  name,color=category_values(self.payload())
                  if db.execute('SELECT 1 FROM event_categories WHERE name=? COLLATE NOCASE',(name,)).fetchone():return self.send(409,{'error':'Nom déjà utilisé'})
                  cid='cat_'+uuid.uuid4().hex[:12]
                  pos=db.execute('SELECT COALESCE(MAX(position),0)+1 FROM event_categories').fetchone()[0]
                  db.execute('INSERT INTO event_categories VALUES (?,?,?,?)',(cid,name,color,pos))
                  return self.send(201,{'id':cid,'name':name,'color':color,'position':pos,'usage_count':0})
            if path.startswith('/api/categories/'):
                cid=path.rsplit('/',1)[1]
                if not re.fullmatch(r'[a-z0-9_-]{1,48}',cid):raise ValueError('ID invalide')
                if not db.execute('SELECT 1 FROM event_categories WHERE id=?',(cid,)).fetchone():return self.send(404,{'error':'Type introuvable'})
                if method=='PUT':
                  name,color=category_values(self.payload())
                  if db.execute('SELECT 1 FROM event_categories WHERE name=? COLLATE NOCASE AND id<>?',(name,cid)).fetchone():return self.send(409,{'error':'Nom déjà utilisé'})
                  db.execute('UPDATE event_categories SET name=?,color=? WHERE id=?',(name,color,cid))
                  db.execute('UPDATE events SET color=? WHERE category=?',(color,cid))
                  return self.send(200,{'id':cid,'name':name,'color':color})
                if method=='DELETE':
                  count=db.execute('SELECT COUNT(*) FROM events WHERE category=?',(cid,)).fetchone()[0]
                  if count:return self.send(409,{'error':f'Type utilisé par {count} bloc(s)'})
                  if db.execute('SELECT COUNT(*) FROM event_categories').fetchone()[0]<=1:return self.send(409,{'error':'Conserver au moins un type'})
                  db.execute('DELETE FROM event_categories WHERE id=?',(cid,));return self.send(200,{'ok':True})
            if path=='/api/events':
                if method=='GET':return self.send(200,[dict(x) for x in db.execute('SELECT e.id,e.title,e.start,e.end,e.category,c.color FROM events e JOIN event_categories c ON c.id=e.category ORDER BY e.start,e.id')])
                if method=='POST':
                  values=event_values(db,self.payload());eid=str(uuid.uuid4())
                  db.execute('INSERT INTO events VALUES (?,?,?,?,?,?)',(eid,*values))
                  return self.send(201,dict(zip(('id','title','start','end','category','color'),(eid,*values))))
            if path.startswith('/api/events/'):
                eid=path.rsplit('/',1)[1]
                try:uuid.UUID(eid)
                except ValueError:raise ValueError('ID invalide')
                if method=='PUT':
                  values=event_values(db,self.payload())
                  cur=db.execute('UPDATE events SET title=?,start=?,end=?,category=?,color=? WHERE id=?',(*values,eid))
                elif method=='DELETE':cur=db.execute('DELETE FROM events WHERE id=?',(eid,))
                else:return self.send(405,{'error':'Méthode interdite'})
                return self.send(200,{'ok':True}) if cur.rowcount else self.send(404,{'error':'Bloc introuvable'})
            if path == '/api/settings/all' and method == 'PUT':
                data=self.payload()
                if not isinstance(data,dict) or set(data)!={'settings','categories','backup'}:raise ValueError('Paramètres incomplets')
                opts,cats,bkp=data['settings'],data['categories'],data['backup']
                if not isinstance(opts,dict) or not isinstance(cats,list) or not isinstance(bkp,dict):raise ValueError('Format invalide')
                if set(bkp)!={'frequency','retention_days','weekly_day'}:raise ValueError('Sauvegarde invalide')
                freq,days,weekday=(bkp[x] for x in ('frequency','retention_days','weekly_day'))
                if freq not in ('daily','weekly') or type(days)!=int or not 15<=days<=3650 or type(weekday)!=int or weekday not in range(7):raise ValueError('Conservation ou fréquence invalide')
                if not cats or len(cats)>100:raise ValueError('Nombre de types invalide')
                existing={r['id']:r for r in db.execute('SELECT * FROM event_categories')}
                incoming=set();names=set();validated=[]
                for cat in cats:
                    if not isinstance(cat,dict) or set(cat)!={'id','name','color'}:raise ValueError('Type invalide')
                    cid=cat['id']; name,color=category_values(cat)
                    if not isinstance(cid,str) or not re.fullmatch(r'[a-z0-9_-]{1,48}',cid):raise ValueError('Identifiant de type invalide')
                    if cid in incoming or name.casefold() in names:raise ValueError('Type en doublon')
                    incoming.add(cid);names.add(name.casefold());validated.append((cid,name,color))
                removed=set(existing)-incoming
                for cid in removed:
                    if db.execute('SELECT 1 FROM events WHERE category=? LIMIT 1',(cid,)).fetchone():raise ValueError('Type utilisé par des blocs : '+existing[cid]['name'])
                if set(opts)!={'theme','todayBorderColor','todayBorderWidth','weekend','holiday'}:raise ValueError('Options invalides')
                for key,val in opts.items():
                    if key=='theme':
                        if val not in ('light','dark','auto'):raise ValueError('Thème invalide')
                    elif key=='todayBorderWidth':
                        if type(val)!=int or val not in (1,2,3):raise ValueError('Épaisseur invalide')
                    elif not isinstance(val,str) or not HEX.fullmatch(val):raise ValueError('Couleur invalide')
                # Validation terminée : les écritures suivantes sont atomiques dans la même connexion SQLite.
                db.execute('CREATE TABLE IF NOT EXISTS backup_settings (id INTEGER PRIMARY KEY CHECK(id=1), frequency TEXT NOT NULL, retention_days INTEGER NOT NULL, weekly_day INTEGER NOT NULL)')
                for key,val in opts.items():
                    db.execute('INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',(key,json.dumps(val)))
                for cid in removed:db.execute('DELETE FROM event_categories WHERE id=?',(cid,))
                # Éviter les collisions temporaires lors d'un échange de noms.
                for cid in incoming & set(existing):db.execute('UPDATE event_categories SET name=? WHERE id=?',('__tmp_'+uuid.uuid4().hex,cid))
                for pos,(cid,name,color) in enumerate(validated):
                    db.execute('INSERT INTO event_categories(id,name,color,position) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,color=excluded.color,position=excluded.position',(cid,name,color,pos))
                db.execute('UPDATE events SET color=(SELECT c.color FROM event_categories c WHERE c.id=events.category) WHERE EXISTS (SELECT 1 FROM event_categories c WHERE c.id=events.category)')
                db.execute('INSERT INTO backup_settings(id,frequency,retention_days,weekly_day) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET frequency=excluded.frequency,retention_days=excluded.retention_days,weekly_day=excluded.weekly_day',(freq,days,weekday))
                return self.send(200,{'ok':True})
            if path=='/api/settings':
                if method=='GET':return self.send(200,{x['key']:json.loads(x['value']) for x in db.execute('SELECT * FROM settings')})
                if method=='PUT':
                  data=self.payload()
                  if not isinstance(data,dict):raise ValueError('Objet attendu')
                  for key,val in data.items():
                      if key not in SETTINGS:raise ValueError('Option inconnue')
                      if key=='theme' and val not in ('light','dark','auto'):raise ValueError('Thème invalide')
                      if key=='todayBorderWidth' and (type(val)!=int or val not in (1,2,3)):raise ValueError('Épaisseur invalide')
                      if key not in ('theme','todayBorderWidth') and (not isinstance(val,str) or not HEX.fullmatch(val)):raise ValueError('Couleur invalide')
                      db.execute('INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',(key,json.dumps(val)))
                  return self.send(200,data)
        return self.send(404,{'error':'Route inconnue'})
    def safe(self,method):
        try:
            with RESTORE_LOCK:
                return self.handle_api(method)
        except (ValueError,OverflowError) as err:return self.send(400,{'error':str(err)})
        except (OSError,URLError,UnicodeError) as err:return self.send(502,{'error':'Source scolaire indisponible : '+str(err)[:120]})
        except RuntimeError as err:return self.send(409,{'error':str(err)})
        except sqlite3.IntegrityError:return self.send(409,{'error':'Conflit de données'})
        except sqlite3.Error as err:
            print('SQLite error',err,flush=True)
            return self.send(500,{'error':'Erreur SQLite'})
    def do_GET(self):
        if urlsplit(self.path).path.startswith('/api/'):return self.safe('GET')
        if urlsplit(self.path).path=='/':self.path='/index.html'
        return super().do_GET()
    def do_POST(self):return self.safe('POST')
    def do_PUT(self):return self.safe('PUT')
    def do_DELETE(self):return self.safe('DELETE')

if __name__=='__main__':
    init()
    server=ThreadingHTTPServer(('0.0.0.0',int(os.environ.get('PORT','80'))),Handler)
    BACKUP.start()
    print('FullCalendar Planner v1.1.1 ready',flush=True)
    try: server.serve_forever()
    finally:
        BACKUP.stop()
        server.server_close()
