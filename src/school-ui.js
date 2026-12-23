import './school-ui.css';
/* V0.8.1 : un seul module scolaire, préférences SQLite. */
const $ = id => document.getElementById(id);
const ZONES = ['A','B','C'];
let preferences = {zones:['B'],base:'#b8b778',priority:['holiday','weekend','school']};
let schoolConfig = {zone:'B',auto:true};
let periods = {A:[],B:[],C:[]};
let syncStatus = {};
let busy = false;
const hexRgb = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
function hsl([r,g,b]) {
  r/=255;g/=255;b/=255;
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
  let h=0,s=0,l=(hi+lo)/2;
  if(d){s=d/(1-Math.abs(2*l-1));h=hi===r?((g-b)/d)%6:hi===g?(b-r)/d+2:(r-g)/d+4;h*=60;}
  return [(h+360)%360,s,l];
}
function hex(h,s,l){const a=s*Math.min(l,1-l);const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))));};return '#'+[f(0),f(8),f(4)].map(v=>v.toString(16).padStart(2,'0')).join('');}
function colors() {
  const [h, s, l] = hsl(hexRgb(preferences.base));
  // Palette resserrée : mêmes teinte et saturation pour A/B/C.
  // Bornes évitant des nuances indiscernables aux extrêmes.
  const mid = Math.max(0.39, Math.min(0.63, l));
  const sat = Math.max(0.22, Math.min(0.55, s));
  return {
    A: hex(h, sat, Math.min(0.78, mid + 0.07)),
    B: hex(h, sat, mid),
    C: hex(h, sat, Math.max(0.28, mid - 0.07)),
    // La superposition reste plus soutenue sans devenir presque noire.
    overlap: hex(h, Math.min(0.60, sat + 0.03), Math.max(0.24, mid - 0.17))
  };
}
function teachers(label){return /pr[eé][ -]?rentr[eé]e|enseignants?|professeurs?/i.test(label||'');}
async function api(path,method='GET',payload){const response=await fetch(path,{method,cache:'no-store',headers:{'Content-Type':'application/json'},...(payload===undefined?{}:{body:JSON.stringify(payload)})});const body=await response.json();if(!response.ok)throw Error(body.error||`HTTP ${response.status}`);return body;}
function message(text,failed=false){const node=$('school-message');if(node){node.textContent=text;node.style.color=failed?'#ed7777':'';}}
function item(host,name,color){const span=document.createElement('span');span.className='multi-school-legend-item';const swatch=document.createElement('i');swatch.className='swatch';swatch.style.backgroundColor=color;span.append(swatch,document.createTextNode(name));host.append(span);}
function legend(){const original=$('legend-school')?.closest('span');if(!original)return;original.style.display='none';let host=$('school-zone-legend');if(!host){host=document.createElement('span');host.id='school-zone-legend';host.className='multi-school-legend';original.after(host);}host.replaceChildren();const palette=colors();for(const z of preferences.zones)item(host,`Zone ${z}`,palette[z]);if(preferences.zones.length>1)item(host,'Superposition',palette.overlap);host.style.display=preferences.zones.length?'inline-flex':'none';}
function paint(){
  const palette=colors();
  const priority=preferences.priority || ['holiday','weekend','school'];
  document.querySelectorAll('#calendar [role="cell"][data-date]').forEach(cell=>{
    const day=cell.dataset.date;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
    const zones=preferences.zones.filter(z=>periods[z].some(p=>!teachers(p.label)&&day>=p.start&&day<p.end));
    const facts=window.plannerDayFacts?.(day);
    if(!facts)return;
    const available=new Set();
    if(facts.holiday)available.add('holiday');
    if(facts.weekend)available.add('weekend');
    if(zones.length)available.add('school');
    const winner=priority.find(k=>available.has(k));
    cell.classList.toggle('planner-colored-day',Boolean(winner));
    cell.classList.toggle('multi-school-day',winner==='school');
    if(winner==='school'){
      const bg=zones.length>1?palette.overlap:palette[zones[0]];
      cell.style.setProperty('--day-custom-bg',bg);
      cell.style.setProperty('--day-text-color',zones.length>1||zones[0]==='C'?'#ffffff':'#17233c');
      cell.title=`Vacances scolaires : ${zones.join(', ')}`;
    }else if(winner){
      const style=window.plannerDayPalette?.(winner);
      if(style){cell.style.setProperty('--day-custom-bg',style.color);cell.style.setProperty('--day-text-color',style.text);}
      cell.title=winner==='holiday'?facts.holiday:'Week-end';
    }else{
      cell.style.removeProperty('--day-custom-bg');
      cell.style.removeProperty('--day-text-color');
      cell.title='';
    }
    if(winner)cell.dataset.plannerKind=winner;
    else delete cell.dataset.plannerKind;
  });
  legend();
}
function preview(){const host=$('school-preview');if(!host)return;host.replaceChildren();const palette=colors();for(const [name,key] of [['Zone A','A'],['Zone B','B'],['Zone C','C'],['Superposition','overlap']])item(host,name,palette[key]);legend();}
async function persist(){preferences=await api('/api/school/preferences','PUT',preferences);paint();preview();}
  async function load(){
    // Charger toutes les zones : une période manuelle doit rester gérable même si sa zone est masquée.
    await Promise.all(ZONES.map(async z=>{
      let list=await api(`/api/school/periods?zone=${z}`);
      if(preferences.zones.includes(z)&&!list.length&&schoolConfig.auto){
        try{await api('/api/school/sync','POST',{zone:z});list=await api(`/api/school/periods?zone=${z}`);}
        catch(err){message(`Zone ${z} : ${err.message}`,true);}
      }
      periods[z]=list.filter(p=>!teachers(p.label));
    }));
    paint();renderPeriods();
  }
  function inclusiveEnd(exclusive){
    const date=new Date(`${exclusive}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate()-1);
    return date.toISOString().slice(0,10);
  }
  function exclusiveEnd(inclusive){
    const date=new Date(`${inclusive}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate()+1);
    return date.toISOString().slice(0,10);
  }
  function frDate(iso){return /^\d{4}-\d{2}-\d{2}$/.test(iso||'')?`${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)}`:iso;}
  function parseFrDate(value){
    const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec((value||'').trim());
    if(!m)throw Error('Date attendue au format jj/mm/aaaa');
    const iso=`${m[3]}-${m[2]}-${m[1]}`;
    const d=new Date(`${iso}T12:00:00Z`);
    if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==iso)throw Error('Date invalide');
    return iso;
  }
  function iconButton(label,path){
    const button=document.createElement('button');button.type='button';button.className='secondary school-icon-button';
    button.title=label;button.setAttribute('aria-label',label);
    button.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    return button;
  }
async function run(fn){if(busy)return;busy=true;try{await fn();message('Enregistré ✓');}catch(err){message(err.message,true);}finally{busy=false;}}
  function renderPeriods(){
    const host=$('school-periods');if(!host)return;
    host.replaceChildren();
    const all=ZONES.flatMap(z=>periods[z].map(p=>({...p,zone:z})));
    const manual=all.filter(p=>p.source==='manual').sort((a,b)=>a.start.localeCompare(b.start));
    const title=document.createElement('h5');title.textContent=`Périodes manuelles (${manual.length})`;host.append(title);
    const manualHost=document.createElement('div');manualHost.id='school-manual-list';host.append(manualHost);
    if(!manual.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='Aucune période ajoutée manuellement.';manualHost.append(empty);}
    for(const p of manual){
      const row=document.createElement('div');row.className='school-row';
      const text=document.createElement('span');text.textContent=`Zone ${p.zone} · ${p.label} : ${frDate(p.start)} → ${frDate(inclusiveEnd(p.end))}`;
      const actions=document.createElement('span');actions.className='school-manual-actions';
      const edit=iconButton('Modifier la période', '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4Z"/>');
      edit.addEventListener('click',()=>{
        const label=prompt('Nom de la période',p.label);if(label===null)return;
        const start=prompt('Début (jj/mm/aaaa)',frDate(p.start));if(start===null)return;
        const end=prompt('Fin incluse (jj/mm/aaaa)',frDate(inclusiveEnd(p.end)));if(end===null)return;
        run(async()=>{
          const startIso=parseFrDate(start),endIso=parseFrDate(end);
          if(!label.trim()||endIso<startIso)throw Error('Nom ou dates invalides');
          await api(`/api/school/periods/${encodeURIComponent(p.id)}`,'PUT',{label:label.trim(),start:startIso,end:exclusiveEnd(endIso),zone:p.zone});
          await load();
        });
      });
      const remove=iconButton('Supprimer la période', '<path d="M3 6h18M8 6V4h8v2M5 6l1 14h12l1-14M10 10v7M14 10v7"/>');
      remove.addEventListener('click',()=>{
        if(!confirm(`Supprimer définitivement « ${p.label} » (zone ${p.zone}) ?`))return;
        run(async()=>{await api(`/api/school/periods/${encodeURIComponent(p.id)}`,'DELETE');await load();});
      });
      actions.append(edit,remove);row.append(text,actions);manualHost.append(row);
    }
    const official=all.filter(p=>p.source!=='manual'&&preferences.zones.includes(p.zone)&&p.end>=new Date().toISOString().slice(0,10)).slice(0,50);
    const officialTitle=document.createElement('h5');officialTitle.textContent='Périodes officielles à venir';host.append(officialTitle);
    if(!official.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='Aucune période officielle à afficher.';host.append(empty);}
    for(const p of official){const row=document.createElement('div');row.className='school-row';row.textContent=`Zone ${p.zone} · ${p.label} : ${frDate(p.start)} → ${frDate(inclusiveEnd(p.end))}`;host.append(row);}
  }
function renderPriority(){
  const host=$('school-priority');if(!host)return;
  host.replaceChildren();
  const names={holiday:'Jours fériés',weekend:'Week-ends',school:'Vacances scolaires'};
  for(const [index,kind] of preferences.priority.entries()){
    const row=document.createElement('div');row.className='priority-row';
    const label=document.createElement('span');label.className='priority-label';label.textContent=`${index+1}. ${names[kind]}`;
    const actions=document.createElement('div');actions.className='priority-actions';
    for(const [direction,sign] of [[-1,'↑'],[1,'↓']]){
      const button=document.createElement('button');button.type='button';button.className='secondary';
      button.textContent=sign;button.title=direction<0?'Monter':'Descendre';
      button.setAttribute('aria-label',`${direction<0?'Monter':'Descendre'} ${names[kind]}`);
      button.disabled=index+direction<0||index+direction>=3;
      button.addEventListener('click',()=>run(async()=>{
        const next=[...preferences.priority];
        [next[index],next[index+direction]]=[next[index+direction],next[index]];
        const saved=await api('/api/school/preferences','PUT',{...preferences,priority:next});
        preferences=saved;
        renderPriority();paint();
      }));actions.append(button);
    }row.append(label,actions);host.append(row);
  }
}

function build(){const dialog=$('settings-dialog');if(!dialog||$('school-panel'))return;const section=document.createElement('section');section.className='settings-section';section.id='school-panel';section.innerHTML=`<h3>🏫 Vacances scolaires</h3><p class="muted school-zones-title">Zones à afficher</p><div id="school-checks" class="multi-school-checks"></div><div class="setting-row"><label for="school-base">Couleur de base</label><input type="color" id="school-base"></div><div id="school-preview" class="multi-school-legend school-preview"></div><div class="setting-row"><label for="school-auto">Synchronisation automatique</label><input id="school-auto" type="checkbox"></div><p id="school-last-sync" class="muted"></p><button id="school-sync" type="button" class="secondary">Synchroniser maintenant</button><h4>Périodes enregistrées</h4><div id="school-periods"></div><h4>Ajouter une période manuelle</h4><div class="school-add"><label>Zone<select id="school-manual-zone"><option>A</option><option>B</option><option>C</option></select></label><input id="school-name" maxlength="100" placeholder="Nom" aria-label="Nom de la période"><label>Début<input id="school-start" type="date"></label><label>Fin incluse<input id="school-end" type="date"></label><button type="button" id="school-add" class="primary">Ajouter</button></div><p id="school-message" class="muted" role="status" aria-live="polite"></p>`;const actions=dialog.querySelector('.settings-actions');actions.before(section);
const priorityPanel=document.createElement('section');
priorityPanel.className='settings-section priority-panel';
priorityPanel.innerHTML='<h3>🎨 Priorité des couleurs</h3><div id="school-priority"></div>';
section.before(priorityPanel);
const checks=$('school-checks');for(const z of ZONES){const label=document.createElement('label');const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.dataset.zone=z;checkbox.checked=preferences.zones.includes(z);checkbox.addEventListener('change',()=>run(async()=>{preferences.zones=ZONES.filter(zone=>checks.querySelector(`[data-zone="${zone}"]`).checked);await persist();await load();}));label.append(checkbox,document.createTextNode(` Zone ${z}`));checks.append(label);}
$('school-base').value=preferences.base;$('school-base').addEventListener('change',()=>run(async()=>{preferences.base=$('school-base').value;await persist();}));$('school-auto').checked=schoolConfig.auto;$('school-auto').addEventListener('change',()=>run(async()=>{schoolConfig=await api('/api/school/config','PUT',{auto:$('school-auto').checked});}));$('school-sync').addEventListener('click',()=>run(async()=>{for(const z of preferences.zones)await api('/api/school/sync','POST',{zone:z});await load();}));$('school-add').addEventListener('click',()=>run(async()=>{const start=$('school-start').value,end=$('school-end').value;if(!start||!end||end<start)throw Error('Dates invalides');const next=new Date(`${end}T12:00:00Z`);next.setUTCDate(next.getUTCDate()+1);await api('/api/school/periods','POST',{zone:$('school-manual-zone').value,label:$('school-name').value,start,end:next.toISOString().slice(0,10)});$('school-name').value='';await load();}));preview();renderPriority();}
async function boot(){try{[preferences,schoolConfig,syncStatus]=await Promise.all([api('/api/school/preferences'),api('/api/school/config'),api('/api/school/status')]);}catch(err){console.error('Configuration scolaire',err);return;}preferences.priority ||= ['holiday','weekend','school'];build();await load().catch(err=>message(err.message,true));const cal=$('calendar');if(cal){let pending=false;new MutationObserver(()=>{if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;paint();});}}).observe(cal,{subtree:true,childList:true});}window.addEventListener('planner-appearance-changed',paint);$('settings-open')?.addEventListener('click',()=>{const last=preferences.zones.map(z=>syncStatus[z]).filter(Boolean);$('school-last-sync').textContent=last.length?`Dernière synchro : ${new Date(last.sort().at(-1)).toLocaleString('fr-FR')}`:'Aucune synchronisation';});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
