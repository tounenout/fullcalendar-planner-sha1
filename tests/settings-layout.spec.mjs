import {test, expect} from '@playwright/test';
const base = 'http://<scrubbed-url-domain>';
async function open(page) {
  await page.goto(base + '/', {waitUntil:'load'});
  await expect(page.locator('#status')).toContainText('SQLite connecté');
  await page.locator('#settings-open').click();
  await expect(page.locator('#settings-dialog')).toBeVisible();
}
test('Navigation verticale, hauteur stable et boutons accessibles', async ({page}) => {
  await page.setViewportSize({width:1280,height:800});
  await open(page);
  const dialog = page.locator('#settings-dialog');
  const before = await dialog.boundingBox();
  const nav = page.locator('#planner-settings-tabs');
  await expect(nav).toHaveAttribute('aria-orientation','vertical');
  const navBox = await nav.boundingBox();
  await page.locator('#planner-tab-backups').click();
  const panelBox = await page.locator('#planner-panel-backups').boundingBox();
  expect(navBox.x + navBox.width).toBeLessThan(panelBox.x + 5);
  await page.locator('#planner-tab-general').click();
  const after = await dialog.boundingBox();
  expect(Math.abs(before.height-after.height)).toBeLessThan(2);
  await expect(page.locator('#settings-cancel')).toBeVisible();
  await expect(page.locator('#settings-reset')).toBeVisible();
});
test('Petite fenêtre : pas de scroll horizontal de la navigation', async ({page}) => {
  await page.setViewportSize({width:375,height:700});
  await open(page);
  await page.locator('#planner-tab-school').click();
  await expect(page.locator('#planner-panel-school')).toBeVisible();
  const metrics = await page.locator('#planner-settings-tabs').evaluate(el => ({scroll:el.scrollWidth,client:el.clientWidth}));
  expect(metrics.scroll).toBeLessThanOrEqual(metrics.client+1);
  await expect(page.locator('#settings-cancel')).toBeVisible();
});
