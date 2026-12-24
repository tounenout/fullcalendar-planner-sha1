/* Appliquer utilise le même gestionnaire d'enregistrement que « Enregistrer et fermer ».
   On préserve le dialogue lorsque l'enregistrement est déclenché par Appliquer. */
const form = document.getElementById('settings-form');
const dialog = document.getElementById('settings-dialog');
const footer = form?.querySelector('.settings-actions');

if (form && dialog && footer && !document.getElementById('settings-apply')) {
  const apply = document.createElement('button');
  apply.id = 'settings-apply';
  apply.type = 'submit';
  apply.className = 'secondary';
  apply.textContent = 'Appliquer';
  apply.title = 'Enregistrer sans quitter les paramètres';
  const saveAndClose = footer.querySelector('button[type="submit"]');
  footer.insertBefore(apply, saveAndClose);

  const error = document.getElementById('settings-error');
  const nativeClose = dialog.close.bind(dialog);
  let applying = false;

  // Le gestionnaire existant met à jour SQLite, les thèmes, les types et le calendrier.
  // On ne change que son effet de fermeture lorsque « Appliquer » a été choisi.
  dialog.close = (...args) => {
    if (applying) {
      applying = false;
      error.textContent = 'Paramètres enregistrés ✓';
      error.classList.add('settings-apply-success');
      return;
    }
    nativeClose(...args);
  };

  form.addEventListener('submit', event => {
    applying = event.submitter === apply;
    error.classList.remove('settings-apply-success');
  }, {capture:true});

  // Une validation ou une erreur API doit rendre la fermeture normale disponible.
  new MutationObserver(() => {
    if (applying && error.textContent.trim()) applying = false;
  }).observe(error, {childList:true, characterData:true, subtree:true});

  footer.addEventListener('click', event => {
    if (event.target !== apply) applying = false;
  }, {capture:true});
  dialog.addEventListener('cancel', () => { applying = false; });
  dialog.addEventListener('close', () => { applying = false; });
}
