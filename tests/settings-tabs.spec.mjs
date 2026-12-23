import { test, expect } from '@playwright/test';
const base = 'http://<scrubbed-url-domain>';
async function openSettings(page) {
  await page.goto(base + '/', {waitUntil:'load'});
  await expect(page.locator('#status')).toContainText('SQLite connecté');
  await page.locator('#settings-open').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
}
test('Six onglets et répartition des contrôles', async ({page}) => {
  await openSettings(page);
  const ids = ['appearance','calendar','school','categories','backups','general'];
  await expect(page.getByRole('tab')).toHaveCount(6);
  for (const id of ids) {
    await page.locator(`#planner-tab-${id}`).click();
    await expect(page.locator(`#planner-panel-${id}`)).toBeVisible();
    await expect(page.locator(`#planner-tab-${id}`)).toHaveAttribute('aria-selected','true');
    for (const other of ids.filter(x => x !== id)) await expect(page.locator(`#planner-panel-${other}`)).toBeHidden();
  }
  const fields = {appearance:'#theme-mode',calendar:'#calendar-colors',school:'#school-checks',categories:'#event-colors',backups:'#backup-now',general:'h3'};
  for (const [id, selector] of Object.entries(fields)) {
    await page.locator(`#planner-tab-${id}`).click();
    await expect(page.locator(`#planner-panel-${id} ${selector}`).first()).toBeVisible();
  }
});
test('Changement d’onglet conserve le brouillon et Annuler ne sauvegarde pas', async ({page}) => {
  await openSettings(page);
  const select = page.locator('#theme-mode');
  const original = await select.inputValue();
  const changed = original === 'dark' ? 'light' : 'dark';
  await select.selectOption(changed);
  await page.locator('#planner-tab-calendar').click();
  await page.locator('#planner-tab-appearance').click();
  await expect(select).toHaveValue(changed);
  await page.locator('#settings-cancel').click();
  await page.locator('#settings-open').click();
  await expect(select).toHaveValue(original);
});
test('Clavier et remise à zéro limitée à l’apparence', async ({page}) => {
  await openSettings(page);
  await page.locator('#planner-tab-appearance').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#planner-tab-calendar')).toHaveAttribute('aria-selected','true');
  await page.keyboard.press('End');
  await expect(page.locator('#planner-tab-general')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#settings-reset')).toContainText('apparence et les couleurs');
});
test('Petits écrans et thème sombre : onglets accessibles', async ({page}) => {
  await page.setViewportSize({width:375,height:740});
  await openSettings(page);
  await page.locator('#planner-tab-general').click();
  await expect(page.locator('#planner-panel-general')).toBeVisible();
  await page.locator('#planner-tab-appearance').click();
  await page.locator('#theme-mode').selectOption('dark');
  await expect(page.locator('#planner-tab-appearance')).toBeVisible();
  await page.locator('#settings-cancel').click();
});
