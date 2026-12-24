/* Ajustements UX, sans modification des gestionnaires métier. */
const $ = id => document.getElementById(id);
const css = `
#school-panel.planner-school-split{background:transparent;border:0;padding:0;box-shadow:none;display:flex;flex-direction:column;gap:14px;}
#school-panel .planner-school-card{border:1px solid var(--border);border-radius:12px;padding:14px;background:var(--dialog);min-width:0;}
#school-panel .planner-school-card > :first-child{margin-top:0;}
#school-panel .planner-school-sync-heading{margin:0 0 10px;font-size:1rem;}
#school-panel .planner-school-card .setting-row{margin-top:8px;}
#backup-panel.planner-backup-split{display:flex;flex-direction:column;gap:12px;}
#backup-panel .planner-backup-card{border:1px solid var(--border);border-radius:10px;padding:12px 14px;background:var(--dialog);min-width:0;}
#backup-panel .planner-backup-card h4{margin:0 0 12px;font-size:1rem;}
#backup-panel .planner-backup-card .setting-row:first-of-type{margin-top:0;}
#backup-panel .planner-backup-card .backup-restore{border:0;padding:0;margin:0;}
#backup-panel .planner-backup-card .backup-restore > h4{display:none;}
#backup-panel .planner-backup-card .backup-actions{display:flex!important;justify-content:flex-end!important;width:100%!important;margin:8px 0 0!important;}
#backup-panel .planner-backup-card #backup-now{display:block;width:228px;max-width:100%;margin-left:auto!important;margin-right:0!important;}
#backup-panel #backup-status{display:none;}
#backup-panel .planner-backup-info{white-space:pre-line;margin:0;}
#backup-files .planner-backup-row{display:grid!important;grid-template-columns:minmax(0,1fr) 108px 108px!important;gap:8px;align-items:center;}
#backup-files .planner-backup-row span{min-width:0;overflow-wrap:anywhere;}
#backup-files .planner-backup-row button{width:108px;max-width:100%;padding:8px 5px;font-size:.84rem;}
#settings-dialog .planner-import-row{display:grid;grid-template-columns:minmax(0,1fr) 228px;gap:8px;align-items:center;min-width:0;margin-top:10px;}
#settings-dialog .planner-import-row #backup-import{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;clip-path:inset(50%);}
#settings-dialog .planner-import-picker{display:flex;align-items:center;gap:8px;min-width:0;width:min(100%,288px);min-height:40px;padding:6px 9px;border:1px solid var(--border);border-radius:7px;background:var(--dialog);cursor:pointer;}
#settings-dialog .planner-import-picker:focus-within{outline:2px solid currentColor;outline-offset:2px;}
#settings-dialog .planner-import-choose{flex:none;background:var(--border);border-radius:4px;padding:5px 8px;font-size:.8rem;}
#settings-dialog .planner-import-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.82rem;min-width:0;}
#settings-dialog .planner-import-row #backup-import-go{width:228px;max-width:100%;min-height:40px;padding:8px 6px;font-size:.82rem;white-space:nowrap;}
#backup-panel .planner-backup-import-label{display:block;margin-bottom:8px;}
@media(max-width:720px){#backup-files .planner-backup-row{grid-template-columns:minmax(0,1fr) 86px 86px!important;}#backup-files .planner-backup-row button{width:86px;font-size:.75rem;}#settings-dialog .planner-import-row{grid-template-columns:minmax(0,1fr);}#settings-dialog .planner-import-row #backup-import-go{width:100%;}#settings-dialog .planner-import-picker{width:100%;}}
@media(max-width:440px){#backup-files .planner-backup-row{grid-template-columns:1fr 1fr!important;}#backup-files .planner-backup-row span{grid-column:1/-1;}#backup-files .planner-backup-row button{width:100%;}}
`;
const style = document.createElement('style');
style.textContent = css;
document.head.append(style);
function polishSchool() {
  const school = $('school-panel');
  const auto = $('school-auto')?.closest('.setting-row');
  if (!school || !auto || school.classList.contains('planner-school-split')) return;
  const first = document.createElement('section');
  const second = document.createElement('section');
  first.className = second.className = 'planner-school-card';
  first.setAttribute('aria-label', 'Zones et couleurs des vacances scolaires');
  second.setAttribute('aria-label', 'Synchronisation et périodes scolaires');
  const nodes = [...school.children];
  const splitAt = nodes.indexOf(auto);
  if (splitAt < 1) return;
  nodes.slice(0, splitAt).forEach(node => first.append(node));
  nodes.slice(splitAt).forEach(node => second.append(node));
  const heading = document.createElement('h4');
  heading.className = 'planner-school-sync-heading';
  heading.textContent = 'Synchronisation et périodes';
  second.prepend(heading);
  school.append(first, second);
  school.classList.add('planner-school-split');
}
function polishImport() {
  const input = $('backup-import');
  const button = $('backup-import-go');
  if (!input || !button || input.closest('.planner-import-row')) return;
  const row = document.createElement('div');
  row.className = 'planner-import-row';
  input.before(row);
  const picker = document.createElement('label');
  picker.className = 'planner-import-picker';
  picker.htmlFor = input.id;
  const choose = document.createElement('span');
  choose.className = 'planner-import-choose';
  choose.textContent = 'Choisir un fichier';
  const name = document.createElement('span');
  name.className = 'planner-import-name';
  name.textContent = 'Aucun fichier sélectionné';
  input.addEventListener('change', () => { name.textContent = input.files?.[0]?.name || 'Aucun fichier sélectionné'; });
  picker.append(input, choose, name);
  row.append(picker, button);
  button.textContent = 'Restaurer le fichier';
  button.title = 'Restaurer le fichier sélectionné';
}
function polishBackupSections() {
  const panel = $('backup-panel');
  const status = $('backup-status');
  const actions = panel?.querySelector('.backup-actions');
  const restore = panel?.querySelector('.backup-restore');
  if (!panel || !status || !actions || !restore || panel.classList.contains('planner-backup-split')) return;
  const makeCard = title => {
    const card = document.createElement('section');
    card.className = 'planner-backup-card';
    const heading = document.createElement('h4');
    heading.textContent = title;
    card.append(heading);
    return card;
  };
  const active = makeCard('Base active');
  const config = makeCard('Paramétrage');
  const backups = makeCard('Sauvegardes');
  const restoration = makeCard('Restauration');
  const importing = makeCard('Import');
  const originText = document.createElement('p');
  const backupText = document.createElement('p');
  originText.className = backupText.className = 'muted planner-backup-info';
  active.append(originText);
  backups.append(backupText, actions);
  for (const id of ['backup-frequency', 'backup-weekday', 'backup-retention']) {
    const row = $(id)?.closest('.setting-row');
    if (row) config.append(row);
  }
  // Déplacer les nœuds existants préserve les listeners de restauration et d'import.
  const files = $('backup-files');
  const fileLabel = restore.querySelector('label[for="backup-import"]');
  const importRow = restore.querySelector('.planner-import-row');
  const warning = importRow?.nextElementSibling;
  if (files) restoration.append(files);
  if (fileLabel) { fileLabel.classList.add('planner-backup-import-label'); importing.append(fileLabel); }
  if (importRow) importing.append(importRow);
  if (warning?.classList.contains('muted')) importing.append(warning);
  const error = $('backup-error');
  if (error) importing.append(error);
  restore.remove();
  panel.append(active, config, backups, restoration, importing);
  panel.classList.add('planner-backup-split');
  const refresh = () => {
    const parts = status.textContent.split(/\n\s*\n/);
    originText.textContent = parts.length > 1 ? parts[0] : status.textContent;
    backupText.textContent = parts.length > 1 ? parts.slice(1).join('\n\n') : '';
  };
  new MutationObserver(refresh).observe(status, {childList:true,characterData:true,subtree:true});
  refresh();
}
let busy = false;
async function polishBackups() {
  const host = $('backup-files');
  if (!host || busy) return;
  const rows = [...host.children].filter(el => el.classList.contains('setting-row'));
  if (!rows.length || rows.every(row => row.classList.contains('planner-backup-row'))) return;
  busy = true;
  try {
    const response = await fetch('/api/backups/files', {cache:'no-store'});
    if (!response.ok) return;
    const files = await response.json();
    if (!Array.isArray(files) || files.length !== rows.length || rows.some(row => !row.isConnected)) return;
    rows.forEach((row, index) => {
      if (row.classList.contains('planner-backup-row')) return;
      const name = files[index]?.name;
      if (typeof name !== 'string') return;
      const restore = row.querySelector('button');
      if (!restore) return;
      const download = document.createElement('button');
      download.type = 'button';
      download.className = 'secondary';
      download.textContent = 'Télécharger';
      download.setAttribute('aria-label', `Télécharger ${name}`);
      download.addEventListener('click', () => {
        const link = document.createElement('a');
        link.href = '/api/backups/download?name=' + encodeURIComponent(name);
        link.download = name;
        document.body.append(link);
        link.click();
        link.remove();
      });
      restore.setAttribute('aria-label', `Restaurer ${name}`);
      row.classList.add('planner-backup-row');
      row.insertBefore(download, restore);
    });
  } catch (error) {
    console.error('Liste des sauvegardes indisponible', error);
  } finally { busy = false; }
}
function init() {
  const form = $('settings-form');
  if (!form) return;
  const about = $('planner-tab-general');
  if (about) about.textContent = '⚙️ À propos';
  polishImport();
  polishSchool();
  polishBackupSections();
  new MutationObserver(polishSchool).observe(form, {childList:true});
  const backups = $('backup-files');
  if (backups) {
    new MutationObserver(() => { if (!busy) void polishBackups(); }).observe(backups, {childList:true});
    void polishBackups();
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
else init();
