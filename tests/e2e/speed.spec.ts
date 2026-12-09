// 003 FR-256 (IMP-094): a tap changes its row at once, with "Saving…" until the server answers,
// and goes back if the save fails.
import { expect, test } from '@playwright/test';
import { formatHHMM, utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
const MIN = 60_000;
const local = (msFromNow: number) => utcToLocal(Date.now() + msFromNow, ZONE);

test('CK-256 FR-256 a tap shows at once with Saving…, and goes back if the save fails', async ({
  browser,
}) => {
  const ahead = local(10 * MIN);
  test.skip(ahead.date !== local(0).date, 'the dose would fall tomorrow in Dad’s zone');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const made = await page.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'Speed QA', times: [ahead.hhmm] },
  });
  expect(made.status()).toBe(201);
  await page.reload();
  const label = `Speed QA ${formatHHMM(ahead.hhmm)}`;
  const row = page.locator('li', { hasText: 'Speed QA' });
  const given = page.getByRole('button', { name: `Given: ${label}` });

  // A save that fails: the row goes back to how it was and the error shows.
  await page.route('**/api/doses', async (route) => {
    await new Promise((r) => setTimeout(r, 800));
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'unavailable', message: 'Try again.' } }),
    });
  });
  await given.click();
  await expect(row.getByText('Saving…')).toBeVisible({ timeout: 300 });
  await expect(row.getByRole('button', { name: `Undo ${label}` })).toHaveCount(0);
  await expect(given).toBeVisible({ timeout: 3_000 });
  await expect(row.getByText('Saving…')).toHaveCount(0);
  await expect(page.getByRole('alert').first()).toBeVisible();
  await page.unroute('**/api/doses');

  // A slow save that works: the row shows Given and Saving… at once, then who and when.
  await page.route('**/api/doses', async (route) => {
    await new Promise((r) => setTimeout(r, 1_000));
    await route.continue();
  });
  const t0 = Date.now();
  await given.click();
  await expect(row.getByText('Saving…')).toBeVisible({ timeout: 300 });
  console.log(`row changed ${Date.now() - t0} ms after the tap`);
  await expect(given).toHaveCount(0);
  await expect(row.getByRole('button', { name: `Undo ${label}` })).toBeVisible({ timeout: 5_000 });
  await expect(row.getByText('Saving…')).toHaveCount(0);
  await expect(row).toContainText(/ · \d{1,2}:\d{2} [AP]M/);
  await page.unroute('**/api/doses');
  await ctx.close();
});

test('CK-209 NFR-209 a tab asks for its data at the tap, not after its screen appears', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  await page.waitForTimeout(3_500); // the tab files load quietly in the background
  for (const [name, api] of [
    ['History', '/api/history'],
    ['Schedule', '/api/schedule'],
    ['Family', '/api/members'],
  ] as const) {
    const asked = page.waitForRequest((r) => new URL(r.url()).pathname === api);
    const t0 = Date.now();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    await asked;
    const ms = Date.now() - t0;
    console.log(`${name}: data asked for ${ms} ms after the tap`);
    expect(ms).toBeLessThan(150); // was about 300 ms: React's hold on a screen that suspended
    await expect(page.getByText('Loading…')).toHaveCount(0);
    await expect(page.locator('main h1').first()).toHaveText(name);
  }
  await ctx.close();
});
