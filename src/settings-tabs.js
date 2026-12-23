/* Onglets de paramètres : présentation uniquement, API et champs existants conservés. */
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
    const button = document.getElementById(`planner-tab-${key}`);
    button.scrollIntoView({block:'nearest', inline:'nearest'});
    if (focus) button.focus();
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
    panel.hidden = true;
    panels.set(key, panel);
  }
  const heading = document.getElementById('settings-heading');
  heading.after(nav);
  const error = document.getElementById('settings-error');
  // Les erreurs globales restent visibles, indépendamment de l'onglet actif.
  error.setAttribute('role', 'alert');
  error.setAttribute('aria-live', 'assertive');
  nav.after(error);
  for (const panel of panels.values()) form.querySelector('.settings-actions').before(panel);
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
  // Le bouton ne réinitialise que les couleurs et l'apparence, pas SQLite ni les catégories.
  const reset = document.getElementById('settings-reset');
  if (reset) {
    reset.textContent = 'Réinitialiser l’apparence et les couleurs';
    reset.title = 'Remet les couleurs du calendrier, le thème et le cadre du jour aux valeurs par défaut. Enregistrer pour appliquer.';
  }
  nav.addEventListener('keydown', event => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const keys = [...panels.keys()];
    let next = keys.indexOf(active);
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = keys.length - 1;
    else next = (next + (event.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length;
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
  // Les paramètres scolaires arrivent après le chargement asynchrone de SQLite.
  const observer = new MutationObserver(organize);
  observer.observe(form, {childList:true});
  dialog.addEventListener('close', () => activate('appearance'));
  function revealError() {
    if (document.getElementById('category-error')?.textContent?.trim()) activate('categories');
    else if (document.getElementById('backup-error')?.textContent?.trim()) activate('backups');
  }
  form.addEventListener('submit', () => setTimeout(revealError, 0));
  document.getElementById('category-error')?.addEventListener('DOMNodeInserted', revealError);
  // Observer les messages d'erreur asynchrones, sans modifier leur gestion métier.
  for (const [id, key] of [['category-error','categories'], ['backup-error','backups']]) {
    const node = document.getElementById(id);
    if (!node) continue;
    new MutationObserver(() => { if (node.textContent.trim() && dialog.open) activate(key); })
      .observe(node, {childList:true, characterData:true, subtree:true});
  }
}
const css = `
#settings-dialog{width:min(860px,calc(100% - 24px));max-height:90vh;}
#settings-dialog .planner-settings-tabs{display:flex;gap:6px;overflow-x:auto;padding:4px 1px 10px;scrollbar-width:thin;scroll-snap-type:x proximity;}
#settings-dialog .planner-settings-tab{flex:0 0 auto;white-space:nowrap;padding:9px 12px;font-size:.88rem;scroll-snap-align:start;}
#settings-dialog .planner-settings-tab[aria-selected="true"]{background:var(--primary);color:#fff;border-color:var(--primary);}
#settings-dialog .planner-settings-panel[hidden]{display:none!important;}
#settings-dialog .planner-settings-panel{min-height:170px;display:flex;flex-direction:column;gap:12px;}
#settings-dialog .planner-settings-panel>.settings-section{margin:0;}
#settings-dialog #settings-error:not(:empty){padding:9px 12px;border:1px solid currentColor;border-radius:8px;}
#settings-dialog .settings-actions{z-index:2;}
@media(max-width:480px){#settings-dialog{padding:14px;}#settings-dialog .planner-settings-tab{font-size:.82rem;padding:8px 10px;}#settings-dialog .settings-actions{bottom:-14px;}}
`;
const style = document.createElement('style');
style.textContent = css;
document.head.append(style);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeSettingsTabs, {once:true});
else initializeSettingsTabs();
