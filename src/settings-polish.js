/* Retouches UX des paramètres, sans modifier les opérations de sauvegarde/restauration. */
const $ = id => document.getElementById(id);
const css = `
#school-panel .school-sync-section{margin:14px 0;padding:14px;border:1px solid var(--border);border-radius:10px;background:var(--dialog);}
#school-panel .school-sync-section h4{margin:0 0 10px;}
#school-panel .school-sync-section .setting-row{border-bottom:0;}
#backup-files .planner-backup-row{display:grid!important;grid-template-columns:minmax(0,1fr) 108px 108px!important;gap:8px;align-items:center;}
#backup-files .planner-backup-row span{min-width:0;overflow-wrap:anywhere;}
#backup-files .planner-backup-row button{width:108px;max-width:100%;padding:8px 5px;font-size:.84rem;}
#settings-dialog .planner-import-row{display:grid;grid-template-columns:minmax(0,1fr) 224px;gap:8px;align-items:center;}
#settings-dialog .planner-import-row #backup-import{min-width:0;width:100%;}
#settings-dialog .planner-import-row #backup-import-go{width:224px;max-width:100%;min-height:40px;}
@media(max-width:720px){#backup-files .planner-backup-row{grid-template-columns:minmax(0,1fr) 86px 86px!important;}#backup-files .planner-backup-row button{width:86px;font-size:.75rem;}#settings-dialog .planner-import-row{grid-template-columns:minmax(0,1fr);}#settings-dialog .planner-import-row #backup-import-go{width:100%;}}
@media(max-width:440px){#backup-files .planner-backup-row{grid-template-columns:1fr 1fr!important;}#backup-files .planner-backup-row span{grid-column:1/-1;}#backup-files .planner-backup-row button{width:100%;}}
`;
const style = document.createElement('style');
style.textContent = css;
document.head.append(style);
function polishSchool() {
  const school = $('school-panel');
  if (!school || school.querySelector('.school-sync-section')) return;
  const auto = $('school-auto')?.closest('.setting-row');
  const status = $('school-last-sync');
  const sync = $('school-sync');
  if (!auto || !status || !sync) return;
  const section = document.createElement('section');
  section.className = 'school-sync-section';
  const title = document.createElement('h4');
  title.textContent = 'Synchronisation automatique';
  auto.before(section);
  section.append(title, auto, status, sync);
}
function polishImport() {
  const input = $('backup-import');
  const button = $('backup-import-go');
  if (!input || !button || input.closest('.planner-import-row')) return;
  const row = document.createElement('div');
  row.className = 'planner-import-row';
  input.before(row);
  row.append(input, button);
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
  new MutationObserver(polishSchool).observe(form, {childList:true});
  const backups = $('backup-files');
  if (backups) {
    new MutationObserver(() => { if (!busy) void polishBackups(); }).observe(backups, {childList:true});
    void polishBackups();
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
else init();
