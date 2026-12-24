import './settings-apply.js';
import './timegrid-hours.js';
/* Organisation visuelle des vacances scolaires. Les champs et leurs écouteurs sont conservés. */
const style = document.createElement('style');
style.textContent = `
/* Même fond que les autres panneaux Paramètres, y compris Calendrier. */
#school-panel.planner-school-split .planner-school-card{min-width:0;background:var(--surface);}
#school-panel .planner-school-card h4{margin:0 0 12px;font-size:1rem;}
#school-panel .planner-school-card .school-zones-title{display:none;}
#school-panel .planner-school-card .school-periods-title{display:none;}
#school-panel .planner-school-card .school-periods-list{min-width:0;}
#school-panel .planner-school-card .school-add{margin-top:12px;}
#school-panel #school-periods{display:none!important;}
/* Les titres des cartes remplacent les sous-titres répétés. */
#school-panel .planner-school-card.school-sync-card > h4{display:none;}
#school-panel .planner-school-card .school-periods-list > h5{display:none;}
`;
document.head.append(style);

function makeSchoolCard(title) {
  const card = document.createElement('section');
  card.className = 'planner-school-card';
  const heading = document.createElement('h4');
  heading.textContent = title;
  card.append(heading);
  return card;
}

function organiseSchool() {
  const panel = document.getElementById('school-panel');
  if (!panel?.classList.contains('planner-school-split') || panel.dataset.fiveSections) return;
  const get = id => document.getElementById(id);
  const autoRow = get('school-auto')?.closest('.setting-row');
  const colorRow = get('school-base')?.closest('.setting-row');
  const periods = get('school-periods');
  const add = panel.querySelector('.school-add');
  if (!autoRow || !colorRow || !periods || !add) return;

  const zones = makeSchoolCard('Zones à afficher');
  const colors = makeSchoolCard('Couleur de base et couleurs des zones');
  const sync = makeSchoolCard('Synchronisation automatique');
  sync.classList.add('school-sync-card');
  const official = makeSchoolCard('Périodes officielles à venir');
  const manual = makeSchoolCard('Périodes manuelles');
  const checks = get('school-checks');
  if (checks) zones.append(checks);
  colors.append(colorRow);
  const preview = get('school-preview');
  if (preview) colors.append(preview);
  sync.append(autoRow);
  for (const id of ['school-last-sync', 'school-sync']) {
    const element = get(id);
    if (element) sync.append(element);
  }
  const officialList = document.createElement('div');
  const manualList = document.createElement('div');
  officialList.className = manualList.className = 'school-periods-list';
  official.append(officialList, periods);
  manual.append(manualList);
  const addTitle = add.previousElementSibling;
  if (addTitle?.tagName === 'H4') {
    addTitle.textContent = 'Ajouter une période manuelle';
    manual.append(addTitle);
  }
  manual.append(add);
  const message = get('school-message');
  if (message) manual.append(message);

  // Les sous-titres H5 restent dans le DOM pour répartir les périodes correctement.
  function distributePeriods() {
    const nodes = [...periods.children];
    if (!nodes.length) return;
    officialList.replaceChildren();
    manualList.replaceChildren();
    let target = manualList;
    for (const node of nodes) {
      if (node.tagName === 'H5' && node.textContent.startsWith('Périodes officielles')) target = officialList;
      target.append(node);
    }
  }
  new MutationObserver(distributePeriods).observe(periods, {childList:true});
  distributePeriods();
  panel.replaceChildren(zones, colors, sync, official, manual);
  panel.dataset.fiveSections = 'true';
}

function initSchoolSections() {
  const form = document.getElementById('settings-form');
  if (!form) return;
  organiseSchool();
  new MutationObserver(organiseSchool).observe(form, {childList:true,subtree:true});
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initSchoolSections, {once:true});
else initSchoolSections();
