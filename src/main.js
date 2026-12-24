import { Calendar } from 'fullcalendar';
import multiMonthPlugin from 'fullcalendar/multimonth';
import dayGridPlugin from 'fullcalendar/daygrid';
import timeGridPlugin from 'fullcalendar/timegrid';
import listPlugin from 'fullcalendar/list';
import interactionPlugin from 'fullcalendar/interaction';
import classicThemePlugin from 'fullcalendar/themes/classic';
import frLocale from 'fullcalendar/locales/fr';
import 'fullcalendar/skeleton.css';
import 'fullcalendar/themes/classic/theme.css';
import 'fullcalendar/themes/classic/palette.css';
import './style.css';
import { preferredTextColor } from './contrast.js';
import { holidaysForYear } from './holidays.js';

const $ = id => document.getElementById(id);
const baseColors = { conges:'#267d55', rtt:'#2563eb', vacances:'#ba5b16', autre:'#8256c5', weekend:'#e9eff7', holiday:'#ffe4e7' };
const labels = { conges:'Congés', rtt:'RTT', vacances:'Vacances personnelles', autre:'Autre', weekend:'Week-ends', holiday:'Jours fériés' };
const calendarKinds = ['weekend','holiday'];
let categories = [];
const defaults = { ...baseColors, theme:'light', todayBorderColor:'#3b82f6', todayBorderWidth:2 };
const settingsKey = 'fullcalendar-planner-colors-v1';
const systemDark = matchMedia('(prefers-color-scheme: dark)');
let settings = { ...defaults };
let currentId = null;
let busy = false;
let ready = false;
const holidayCache = new Map();
const hex = x => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);

function status(message, failed = false) {
  $('status').textContent = message;
  $('status').classList.toggle('status-error', failed);
}
function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function addDays(value, days) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === value;
}
function pretty(value) {
  return new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
}
function description(start,end) {
  return start === addDays(end,-1) ? pretty(start) : `Du ${pretty(start)} au ${pretty(addDays(end,-1))}`;
}
async function api(path, method='GET', data) {
  const options = {method, headers:{}};
  if (data !== undefined) {
    options.headers['Content-Type']='application/json';
    options.body=JSON.stringify(data);
  }
  const response = await fetch(path, options);
  let body;
  try { body=await response.json(); } catch { throw new Error('Réponse API invalide'); }
  if (!response.ok) throw new Error(body.error || `Erreur HTTP ${response.status}`);
  return body;
}
function applyTheme() {
  const theme = settings.theme === 'auto' ? (systemDark.matches ? 'dark':'light') : settings.theme;
  document.documentElement.setAttribute('data-theme',theme);
  document.documentElement.style.colorScheme=theme;
}
systemDark.addEventListener('change',()=>{if(settings.theme==='auto') applyTheme();});
function dayKind(date) {
  const key=dateKey(date),year=date.getFullYear();
  if(!holidayCache.has(year)) holidayCache.set(year,holidaysForYear(year));
  if(holidayCache.get(year).has(key)) return ['holiday',holidayCache.get(year).get(key)];
  if(date.getDay()===0||date.getDay()===6) return ['weekend','Week-end'];
  return [null,''];
}
window.plannerDayFacts = (day) => {
  const date = new Date(`${day}T12:00:00Z`);
  const year = date.getUTCFullYear();
  if (!holidayCache.has(year)) holidayCache.set(year, holidaysForYear(year));
  return {holiday: holidayCache.get(year).get(day) || null,
          weekend: date.getUTCDay() === 0 || date.getUTCDay() === 6};
};
window.plannerDayPalette = kind => ({color:settings[kind],text:preferredTextColor(settings[kind])});
function decorateDay(info) {
  const [kind,label]=dayKind(info.date);
  info.el.classList.add('planner-day-cell');
  if(kind){info.el.classList.add('planner-colored-day');info.el.dataset.plannerKind=kind;info.el.dataset.plannerOriginalKind=kind;if(kind==='holiday')info.el.dataset.plannerHolidayTitle=label;info.el.title=label;}
  if(info.isToday) info.el.classList.add('planner-today');
  paintDay(info.el);
}
function paintDay(cell) {
  const kind = cell.dataset.plannerKind;
  if (kind && kind !== 'school') {
    cell.style.setProperty('--day-custom-bg', settings[kind]);
    cell.style.setProperty('--day-text-color', preferredTextColor(settings[kind]));
  }
  if (cell.classList.contains('planner-today')) {
    cell.style.setProperty('--today-border-color', settings.todayBorderColor);
    cell.style.setProperty('--today-border-width', `${settings.todayBorderWidth}px`);
  }
}
function refreshAppearance() {
  applyTheme();
  document.querySelectorAll('.planner-day-cell').forEach(paintDay);
  calendarKinds.forEach(kind=>{$(`legend-${kind}`).style.backgroundColor=settings[kind];});
  window.dispatchEvent(new Event('planner-appearance-changed'));
}
function categoryById(id) { return categories.find(c => c.id === id); }
function defaultCategoryColor(id) { return categoryById(id)?.color || settings.autre; }
function eventPayload(ev) {
  return {title:ev.title,start:ev.startStr,end:ev.endStr||addDays(ev.startStr,1),category:ev.extendedProps.category||'autre',color:defaultCategoryColor(ev.extendedProps.category)};
}
function eventConfiguration(row) {
  return {id:row.id,title:row.title,start:row.start,end:row.end,allDay:true,color:defaultCategoryColor(row.category),contrastColor:preferredTextColor(defaultCategoryColor(row.category)),extendedProps:{category:row.category}};
}
let calendar;
async function refreshEvents() {
  const items=await api('/api/events');
  calendar.removeAllEvents();
  items.forEach(item=>calendar.addEvent(eventConfiguration(item)));
}
async function persistMove(info) {
  if(!ready||busy){info.revert();return;}
  busy=true;
  try {
    await api(`/api/events/${encodeURIComponent(info.event.id)}`,'PUT',eventPayload(info.event));
    status('Déplacement sauvegardé dans SQLite ✓');
  } catch(err) {info.revert();status(`Déplacement annulé : ${err.message}`,true);}
  finally {busy=false;}
}
function openCreate(start,endExclusive) {
  if(!ready||busy||$('event-dialog').open||endExclusive<=start)return;
  currentId=null;fillCategorySelect();$('event-form').reset();$('event-delete').hidden=true;
  $('event-heading').textContent='Nouveau bloc';$('event-save').textContent='Créer le bloc';$('event-error').textContent='';
  $('selected-dates').textContent=description(start,endExclusive);
  $('event-start').value=start;$('event-end').value=addDays(endExclusive,-1);
  $('event-dialog').showModal();
}
function openEdit(ev) {
  if(!ready||busy||$('event-dialog').open)return;
  currentId=ev.id;fillCategorySelect();$('event-form').reset();$('event-delete').hidden=false;
  $('event-heading').textContent='Modifier le bloc';$('event-save').textContent='Enregistrer';$('event-error').textContent='';
  const end=ev.endStr||addDays(ev.startStr,1);
  $('selected-dates').textContent=description(ev.startStr,end);
  const category=categoryById(ev.extendedProps.category)?.id || categories[0]?.id;
  $('event-title').value=ev.title;$('event-category').value=category;
  $('event-start').value=ev.startStr;$('event-end').value=addDays(end,-1);
  $('event-dialog').showModal();
}
async function refreshCategories() {
  categories = await api('/api/categories');
  fillCategorySelect();
  if ($('settings-dialog').open) renderCategories();
}
function fillCategorySelect() {
  const select = $('event-category');
  const previous = select.value;
  select.replaceChildren();
  for (const category of categories) {
    const option = document.createElement('option');
    option.value = category.id;
    option.textContent = category.name;
    select.append(option);
  }
  if (categories.some(c => c.id === previous)) select.value = previous;
}
function categoryError(message) { $('category-error').textContent = message; }
let draftCategories = [];
function renderCategories() {
  const parent=$('event-colors'); parent.replaceChildren();
  for(const category of draftCategories) {
    const row=document.createElement('div');row.className='category-row';
    const name=document.createElement('input');name.type='text';name.maxLength=40;name.value=category.name;name.setAttribute('aria-label','Nom du type');
    const color=document.createElement('input');color.type='color';color.value=category.color;color.setAttribute('aria-label',`Couleur de ${category.name}`);
    name.addEventListener('input',()=>{category.name=name.value;});
    color.addEventListener('input',()=>{category.color=color.value;});
    const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent='Supprimer';
    remove.disabled=category.usage_count>0 || draftCategories.length<=1;
    remove.title=category.usage_count>0?'Type utilisé par des blocs':'';
    remove.addEventListener('click',()=>{
      if(!confirm(`Retirer « ${category.name} » des modifications à enregistrer ?`))return;
      draftCategories=draftCategories.filter(c=>c.id!==category.id);renderCategories();
    });
    row.append(name,color,remove);parent.append(row);
  }
}
$('category-add').addEventListener('click',()=>{
  const name=$('category-new-name').value.trim();const color=$('category-new-color').value;
  if(!name || name.length>40){categoryError('Nom de type invalide');return;}
  if(draftCategories.some(c=>c.name.trim().toLocaleLowerCase('fr')===name.toLocaleLowerCase('fr'))){categoryError('Nom déjà utilisé');return;}
  const bytes = new Uint8Array(8);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(bytes);
  else { categoryError('Générateur sécurisé indisponible'); return; }
  const id = 'cat_' + Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
  draftCategories.push({id,name,color,usage_count:0});
  $('category-new-name').value='';categoryError('');renderCategories();
});

// v1.2.0 : vues natives FullCalendar. La semaine est horaire, la liste couvre un mois.
const viewNames = {multiMonthYear:'Année',dayGridMonth:'Mois',timeGridWeek:'Semaine',listMonth:'Liste'};
calendar=new Calendar($('calendar'),{
  plugins:[multiMonthPlugin,dayGridPlugin,timeGridPlugin,listPlugin,interactionPlugin,classicThemePlugin],
  initialView:'multiMonthYear',locale:frLocale,firstDay:1,
  multiMonthMaxColumns:3,singleMonthMinWidth:280,
  fixedWeekCount:false,showNonCurrentDates:false,
  headerToolbar:{left:'prev,next today',center:'title',right:'multiMonthYear,dayGridMonth,timeGridWeek,listMonth'},
  buttonText:{today:"Aujourd'hui",...viewNames},
  allDaySlot:true,
  selectable:true,selectMirror:true,editable:true,
  eventStartEditable:true,eventDurationEditable:true,eventResizableFromStart:true,
  dayMaxEvents:2,events:[],
  singleMonthHeaderClass:'planner-month-title',
  singleMonthHeaderInnerClass:'planner-month-title-inner',
  dayCellDidMount:decorateDay,
  dayHeaderDidMount(info){info.el.classList.add('planner-weekday-header');},
  dayCellTopInnerClass(info){return info.isToday?'planner-today-number':'';},
  dateClick(info){if(info.allDay!==false)openCreate(info.dateStr.slice(0,10),addDays(info.dateStr.slice(0,10),1));},
  select(info){if(info.allDay!==false)openCreate(info.startStr.slice(0,10),info.endStr.slice(0,10));},
  eventClick(info){info.jsEvent.preventDefault();openEdit(info.event);},
  eventDrop:persistMove,eventResize:persistMove
});
calendar.render();
$('event-form').addEventListener('submit',async event=>{
  event.preventDefault();if(busy||!ready)return;
  const start=$('event-start').value,last=$('event-end').value;
  const payload={title:$('event-title').value.trim(),start,end:validDate(last)?addDays(last,1):'',category:$('event-category').value,color:defaultCategoryColor($('event-category').value)};
  if(!payload.title||!validDate(payload.start)||!validDate(payload.end)||payload.end<=payload.start){$('event-error').textContent='Vérifie le titre et les dates.';return;}
  busy=true;
  try {
    await api(currentId?`/api/events/${currentId}`:'/api/events',currentId?'PUT':'POST',payload);
    await refreshEvents();await refreshCategories();
    $('event-dialog').close();status('Bloc enregistré dans SQLite ✓');
  } catch(err){$('event-error').textContent=`Enregistrement impossible : ${err.message}`;}
  finally {busy=false;}
});
$('event-delete').addEventListener('click',async()=>{
  if(!ready||busy||!currentId||!confirm('Supprimer définitivement ce bloc ?'))return;
  busy=true;
  try {
    await api(`/api/events/${currentId}`,'DELETE');
    await refreshEvents();await refreshCategories();
    $('event-dialog').close();status('Bloc supprimé ✓');
  } catch(err){$('event-error').textContent=err.message;}
  finally{busy=false;}
});
$('event-cancel').addEventListener('click',()=>{if(!busy)$('event-dialog').close();});
$('event-dialog').addEventListener('close',()=>{currentId=null;calendar.unselect();});
function colorInputs(group,keys) {
  const container=$(group);container.replaceChildren();
  for(const kind of keys){
    const row=document.createElement('div');row.className='setting-row';
    const label=document.createElement('label');label.htmlFor=`settings-${kind}`;label.textContent=labels[kind];
    const picker=document.createElement('input');picker.type='color';picker.id=`settings-${kind}`;picker.value=settings[kind];
    row.append(label,picker);container.append(row);
  }
}
let backupBusy = false;
const backupFrequency = $('backup-frequency');
function toggleBackupDay() { $('backup-weekday-row').hidden = backupFrequency.value !== 'weekly'; }
backupFrequency.addEventListener('change', toggleBackupDay);
async function loadBackupSettings() {
  const data = await api('/api/backups');
  backupFrequency.value = data.settings.frequency;
  $('backup-weekday').value = String(data.settings.weekly_day);
  $('backup-retention').value = String(data.settings.retention_days);
  toggleBackupDay();
  $('backup-status').textContent = data.latest ? `Dernière sauvegarde : ${new Date(data.latest).toLocaleString('fr-FR')}\n${data.count} sauvegarde(s)` : 'Aucune sauvegarde automatique';
  const active=data.active_database;
  const originText=active?.origin === 'restored'
    ? `Base active : restaurée\nSource : ${active.source || 'Inconnue'}\nDate de la sauvegarde : ${active.source_date ? new Date(active.source_date).toLocaleString('fr-FR') : 'Inconnue (fichier importé)'}\nRestauration : ${new Date(active.restored_at).toLocaleString('fr-FR')}`
    : 'Base active : origine non renseignée (restauration antérieure au suivi ou base initiale)';
  $('backup-status').textContent = `${originText}\n\n${$('backup-status').textContent}`;
  if(data.last_error) $('backup-error').textContent = data.last_error;
}
async function loadBackupFiles(){
  const host=$('backup-files');host.replaceChildren();
  const files=await api('/api/backups/files');
  if(!files.length){host.textContent='Aucune sauvegarde disponible.';return;}
  for(const file of files){
    const row=document.createElement('div');row.className='setting-row';
    const label=document.createElement('span');
    label.textContent=`${file.type === 'before_restore' ? 'Avant restauration' : 'Sauvegarde classique'} · ${new Date(file.date).toLocaleString('fr-FR')} (${Math.ceil(file.size/1024)} Ko)`;
    const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='Restaurer';
    button.addEventListener('click',()=>performRestore(file.name));row.append(label,button);host.append(row);
  }
}
async function finishRestore(work){
  if(backupBusy||busy)return;
  if(!confirm('Cette opération remplace les événements, périodes et paramètres actuels. Une sauvegarde de sécurité sera créée. Confirmer ?'))return;
  backupBusy=true;$('backup-error').textContent='';
  try{
    const result=await work();
    alert(`Restauration réussie. Copie de sécurité : ${result.safety_backup}. La page va être rechargée.`);
    location.reload();
  }catch(err){$('backup-error').textContent=`Restauration annulée : ${err.message}`;}
  finally{backupBusy=false;}
}
function performRestore(name){return finishRestore(()=>api('/api/backups/restore','POST',{name}));}
$('backup-import-go').addEventListener('click',()=>{
  const file=$('backup-import').files?.[0];
  if(!file){$('backup-error').textContent='Sélectionne un fichier SQLite.';return;}
  if(file.size>20*1024*1024){$('backup-error').textContent='Fichier supérieur à 20 Mo.';return;}
  finishRestore(async()=>{
    const response=await fetch('/api/backups/import',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
    const data=await response.json();if(!response.ok)throw Error(data.error||'Import impossible');return data;
  });
});
$('backup-now').addEventListener('click', async () => {
  if(backupBusy) return;
  backupBusy=true; $('backup-error').textContent='';
  try { await api('/api/backups','POST'); await loadBackupSettings(); await loadBackupFiles(); }
  catch(err) { $('backup-error').textContent=err.message; }
  finally { backupBusy=false; }
});
$('settings-open').addEventListener('click',async()=>{
  if(!ready||busy||$('settings-dialog').open)return;
  $('theme-mode').value=settings.theme;
  $('today-border-color').value=settings.todayBorderColor;
  $('today-border-width').value=String(settings.todayBorderWidth);
  colorInputs('calendar-colors',calendarKinds);
  $('settings-error').textContent='';categoryError('');
  try {
    await refreshCategories();
    draftCategories=categories.map(c=>({...c}));
    renderCategories();await loadBackupSettings();await loadBackupFiles();
    $('settings-dialog').showModal();
  } catch(err) {status(`Impossible d'actualiser les types : ${err.message}`,true);}
});
$('settings-cancel').addEventListener('click',()=>{if(!busy)$('settings-dialog').close();});
$('settings-reset').addEventListener('click',()=>{
  for(const kind of calendarKinds)$(`settings-${kind}`).value=defaults[kind];
  $('theme-mode').value=defaults.theme;
  $('today-border-color').value=defaults.todayBorderColor;
  $('today-border-width').value=String(defaults.todayBorderWidth);
});
$('settings-form').addEventListener('submit',async event=>{
  event.preventDefault();if(busy||backupBusy||!ready)return;
  const value={theme:$('theme-mode').value,todayBorderColor:$('today-border-color').value,todayBorderWidth:Number($('today-border-width').value)};
  for(const kind of calendarKinds)value[kind]=$(`settings-${kind}`).value;
  const rawDays=$('backup-retention').value.trim();const days=Number(rawDays);
  if(!rawDays||!Number.isInteger(days)||days<15||days>3650){$('settings-error').textContent='Conservation : 15 à 3650 jours.';return;}
  const rows=draftCategories.map(c=>({id:c.id,name:c.name.trim(),color:c.color}));
  if(rows.some(c=>!c.name||c.name.length>40)){categoryError('Nom de type invalide');return;}
  const names=rows.map(c=>c.name.toLocaleLowerCase('fr'));
  if(new Set(names).size!==names.length){categoryError('Deux types portent le même nom');return;}
  busy=true;$('settings-error').textContent='';
  try {
    await api('/api/settings/all','PUT',{settings:value,categories:rows,backup:{frequency:backupFrequency.value,retention_days:days,weekly_day:Number($('backup-weekday').value)}});
    settings={...settings,...value};refreshAppearance();await refreshCategories();await refreshEvents();
    $('settings-dialog').close();status('Tous les paramètres enregistrés ✓');
  } catch(err){$('settings-error').textContent=err.message;}
  finally{busy=false;}
});
async function startup() {
  status('Connexion à SQLite…');
  try {
    const loaded=await api('/api/settings');
    if(!Object.keys(loaded).length){
      let local={};
      try{local=JSON.parse(localStorage.getItem(settingsKey)||'{}')||{};}catch{local={};}
      const initial={...defaults};
      for(const kind of Object.keys(baseColors))if(hex(local[kind]))initial[kind]=local[kind];
      if(['light','dark','auto'].includes(local.theme))initial.theme=local.theme;
      if(hex(local.todayBorderColor))initial.todayBorderColor=local.todayBorderColor;
      if([1,2,3].includes(local.todayBorderWidth))initial.todayBorderWidth=local.todayBorderWidth;
      await api('/api/settings','PUT',initial);settings=initial;
    } else settings={...defaults,...loaded};
    refreshAppearance();await refreshCategories();await refreshEvents();ready=true;
    status('SQLite connecté, données persistantes ✓');
  } catch(err){status(`Erreur SQLite : ${err.message}`,true);}
}
refreshAppearance();startup();
