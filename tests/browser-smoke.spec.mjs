import { test, expect } from '@playwright/test';
const base = 'http://127.0.0.1:18766';

test('La vraie page HTML est servie dans Chromium', async ({ page }) => {
  const response = await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  expect(await response.headerValue('content-type')).toContain('text/html');
  await expect(page.locator('body')).not.toBeEmpty();
});

test('Aucune erreur JavaScript non interceptee au chargement', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(base + '/', { waitUntil: 'load' });
  expect(response?.status()).toBe(200);
  await page.waitForTimeout(1200);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('API des parametres accessible depuis la page', async ({ page }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    const response = await fetch('/api/settings');
    return { status: response.status, data: await response.json() };
  });
  expect(result.status).toBe(200);
  expect(result.data).toBeTruthy();
  expect(typeof result.data).toBe('object');
});
