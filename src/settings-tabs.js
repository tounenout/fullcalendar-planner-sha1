/* v1.1.3 : réorganisation visuelle uniquement, sans changement des champs ni des API. */
const tabs = [
  ['appearance','🎨 Apparence'], ['calendar','🗓️ Calendrier'],
  ['school','🏖️ Vacances scolaires'], ['categories','🏷️ Types d’événements'],
  ['backups','💾 Sauvegardes'], ['general','⚙️ Général']
];
function initializeSettingsTabs() {
  const dialog = document.getElementById('settings-dialog');
  const form = document.getElementById('settings-form');
  if (!dialog || !form || form.querySelector('#planner-settings-tabs')) return;
  const nav = document.createElement('nav');
  nav.id = 'planner-settings-tabs';
  nav.className = 'planner-settings-tabs';
  nav.setAttribute('aria-label', 'Rubriques des paramètres');
  nav.setAttribute('role', 'tablist');
  nav.setAttribute('aria-orientation', 'vertical');
  const panels = new Map();
  let active = 'appearance';
  function activate(key, focus = false) {
    if (!panels.has(key)) return;
    active = key;
    for (const [id, panel] of panels) {
      const selected = id === key;
      panel.hidden = !selected;
      const button = document.getElementById(`planner-tab-${id}`);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    const selectedPanel = panels.get(key);
    selectedPanel.scrollTop = 0;
    if (focus) document.getElementById(`planner-tab-${key}`).focus();
  }
  for (const [key, label] of tabs) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary planner-settings-tab';
    button.id = `planner-tab-${key}`;
    button.textContent = label;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `planner-panel-${key}`);
    button.setAttribute('aria-selected', 'false');
    button.tabIndex = -1;
    button.addEventListener('click', () => activate(key));
    nav.append(button);
    const panel = document.createElement('div');
    panel.id = `planner-panel-${key}`;
    panel.className = 'planner-settings-panel';
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    panel.tabIndex = 0;
    panel.hidden = true;
    panels.set(key, panel);
  }
  const heading = document.getElementById('settings-heading');
  heading.after(nav);
  const error = document.getElementById('settings-error');
  error.setAttribute('role', 'alert');
  error.setAttribute('aria-live', 'assertive');
  nav.after(error);
  const actions = form.querySelector('.settings-actions');
  for (const panel of panels.values()) actions.before(panel);
  const general = document.createElement('section');
  general.className = 'settings-section';
  const title = document.createElement('h3');
  title.textContent = '⚙️ À propos';
  const version = document.createElement('p');
  version.className = 'muted';
  version.textContent = `FullCalendar Planner · ${document.querySelector('.badge')?.textContent?.trim() || 'Version non renseignée'}`;
  const note = document.createElement('p');
  note.className = 'muted';
  note.textContent = 'Les données et les paramètres sont conservés dans SQLite.';
  general.append(title, version, note);
  panels.get('general').append(general);
  const reset = document.getElementById('settings-reset');
  if (reset) {
    reset.textContent = 'Réinitialiser l’apparence et les couleurs';
    reset.title = 'Remet les couleurs du calendrier, le thème et le cadre du jour aux valeurs par défaut. Enregistrer pour appliquer.';
  }
  nav.addEventListener('keydown', event => {
    if (!['ArrowDown','ArrowUp','ArrowRight','ArrowLeft','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const keys = [...panels.keys()];
    let next = keys.indexOf(active);
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = keys.length - 1;
    else next = (next + (['ArrowDown','ArrowRight'].includes(event.key) ? 1 : -1) + keys.length) % keys.length;
    activate(keys[next], true);
  });
  function classify(section) {
    if (section.id === 'school-panel') return 'school';
    if (section.id === 'backup-panel') return 'backups';
    if (section.classList.contains('priority-panel') || section.querySelector('#theme-mode')) return 'appearance';
    if (section.querySelector('#calendar-colors')) return 'calendar';
    if (section.querySelector('#event-colors')) return 'categories';
    return null;
  }
  function organize() {
    for (const section of [...form.querySelectorAll(':scope > .settings-section')]) {
      const key = classify(section);
      if (key) panels.get(key).append(section);
    }
  }
  organize();
  activate('appearance');
  new MutationObserver(organize).observe(form, {childList:true});
  // Mémorisation pendant la session de la page, sans modifier SQLite.
  dialog.addEventListener('close', () => {});
  function revealError() {
    if (document.getElementById('category-error')?.textContent?.trim()) activate('categories');
    else if (document.getElementById('backup-error')?.textContent?.trim()) activate('backups');
  }
  form.addEventListener('submit', () => setTimeout(revealError, 0));
  for (const [id, key] of [['category-error','categories'], ['backup-error','backups']]) {
    const node = document.getElementById(id);
    if (!node) continue;
    new MutationObserver(() => { if (node.textContent.trim() && dialog.open) activate(key); })
      .observe(node, {childList:true, characterData:true, subtree:true});
  }
}
const css = `
#settings-dialog{width:min(960px,calc(100% - 24px));height:85vh;height:85dvh;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);padding:20px;overflow:hidden;}
#settings-dialog #settings-form{height:100%;min-height:0;display:grid;grid-template-columns:210px minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr) auto;gap:10px 16px;}
#settings-dialog #settings-heading{grid-column:1/-1;grid-row:1;}
#settings-dialog .planner-settings-tabs{grid-column:1;grid-row:2/4;display:flex;flex-direction:column;gap:6px;min-height:0;overflow-y:auto;overflow-x:hidden;padding:2px 6px 2px 0;border-right:1px solid var(--border);}
#settings-dialog .planner-settings-tab{width:100%;text-align:left;white-space:normal;padding:11px 12px;font-size:.9rem;flex:0 0 auto;}
#settings-dialog .planner-settings-tab[aria-selected="true"]{background:var(--primary);color:#fff;border-color:var(--primary);}
#settings-dialog #settings-error{grid-column:2;grid-row:2;min-height:0;margin:0;}
#settings-dialog #settings-error:empty{display:none;}
#settings-dialog #settings-error:not(:empty){padding:9px 12px;border:1px solid currentColor;border-radius:8px;}
#settings-dialog .planner-settings-panel{grid-column:2;grid-row:3;min-width:0;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;display:flex;flex-direction:column;gap:12px;padding:2px 8px 8px 2px;}
#settings-dialog .planner-settings-panel[hidden]{display:none!important;}
#settings-dialog .planner-settings-panel>.settings-section{margin:0;flex:0 0 auto;}
#settings-dialog .settings-actions{grid-column:1/-1;grid-row:4;position:static;z-index:2;margin:0;padding:10px 0 0;}
@media(max-width:640px){
 #settings-dialog{padding:12px;width:calc(100% - 12px);height:90vh;height:90dvh;}
 #settings-dialog #settings-form{grid-template-columns:118px minmax(0,1fr);gap:8px;}
 #settings-dialog .planner-settings-tab{font-size:.78rem;padding:9px 6px;overflow-wrap:anywhere;}
 #settings-dialog .planner-settings-panel{padding-right:2px;}
 #settings-dialog .settings-actions{flex-wrap:wrap;gap:6px;}
 #settings-dialog .settings-actions button{font-size:.8rem;padding:8px;}
}
`;
const style = document.createElement('style');
style.textContent = css;
document.head.append(style);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeSettingsTabs, {once:true});
else initializeSettingsTabs();
