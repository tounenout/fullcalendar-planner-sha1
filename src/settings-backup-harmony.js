/* Finitions de l'onglet Sauvegardes. Aucun changement de logique métier. */
const styles = document.createElement('style');
styles.textContent = `
#backup-panel.planner-backup-split .planner-backup-card .setting-row{display:grid!important;grid-template-columns:minmax(0,1fr) 228px!important;gap:8px;align-items:center;}
#backup-panel.planner-backup-split .planner-backup-card .setting-row[hidden]{display:none!important;}
#backup-panel.planner-backup-split .planner-backup-card .setting-row > select,
#backup-panel.planner-backup-split .planner-backup-card .setting-row > input{width:228px!important;max-width:100%;justify-self:end;box-sizing:border-box;}
#backup-panel.planner-backup-split .planner-backup-card .backup-actions{display:flex!important;justify-content:flex-end!important;width:100%!important;}
#backup-panel.planner-backup-split #backup-now{width:228px!important;max-width:100%;margin-left:auto!important;margin-right:0!important;align-self:flex-end;}
#backup-panel.planner-backup-split .planner-backup-warning{margin:2px 2px 0;line-height:1.5;}
@media(max-width:540px){#backup-panel.planner-backup-split .planner-backup-card .setting-row{grid-template-columns:minmax(0,1fr)!important;}#backup-panel.planner-backup-split .planner-backup-card .setting-row > select,#backup-panel.planner-backup-split .planner-backup-card .setting-row > input{width:100%!important;}}
`;
document.head.append(styles);
function finishBackupLayout() {
  const panel = document.getElementById('backup-panel');
  if (!panel?.classList.contains('planner-backup-split') || panel.dataset.harmonyReady) return;
  const cards = [...panel.querySelectorAll(':scope > .planner-backup-card')];
  const importing = cards.find(card => card.querySelector('#backup-import-go'));
  const warning = [...(importing?.querySelectorAll('p.muted') || [])].find(node => node.textContent.trim().startsWith('Attention : la restauration'));
  if (warning) {
    warning.classList.add('planner-backup-warning');
    panel.append(warning);
  }
  const actions = panel.querySelector('.backup-actions');
  if (actions) {
    actions.style.setProperty('display', 'flex', 'important');
    actions.style.setProperty('justify-content', 'flex-end', 'important');
    actions.style.setProperty('width', '100%', 'important');
  }
  panel.dataset.harmonyReady = 'true';
}
function initHarmony() {
  const form = document.getElementById('settings-form');
  if (!form) return;
  finishBackupLayout();
  new MutationObserver(finishBackupLayout).observe(form, {childList:true,subtree:true});
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHarmony, {once:true});
else initHarmony();
