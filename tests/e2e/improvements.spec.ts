// Improvements batches 1–4 (improvements.md): loading, offline banner, sign-out, limits,
// and the overdue band in light and dark (IMP-049).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';

async function axe(page: Page, screen: string) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    bad.map(
      (v) => `${screen}: ${v.id} ${v.help} @ ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

test('CK-39 FR-215 Loading… until data; FR-220 offline banner comes and goes', async ({
  browser,
}) => {
  // Faked answers (page.route) can miss a page the service worker controls (D-023), so tests
  // that fake the server turn the worker off; CK-206 covers the worker itself.
  const ctx = await browser.newContext({ serviceWorkers: 'block', storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.route('**/api/today', async (r) => {
    await new Promise((res) => setTimeout(res, 1500));
    await r.continue();
  });
  await page.goto('/');
  await expect(page.getByText('Loading…')).toBeVisible();
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('Loading…')).toHaveCount(0);
  await page.unroute('**/api/today');

  const banner = page.getByText('No connection. Nothing you tap will be saved until it is back.');
  await expect(banner).toHaveCount(0);
  await ctx.setOffline(true);
  await expect(banner).toBeVisible();
  await axe(page, 'offline-banner');
  await ctx.setOffline(false);
  await expect(banner).toHaveCount(0, { timeout: 5000 });
  await ctx.close();
});

test('CK-15 FR-028 Sign out asks first; Cancel keeps you signed in', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/family');
  await page.getByRole('button', { name: 'Sign out on this phone' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Sign out on this phone?' })).toBeVisible();
  await axe(page, 'sign-out-sheet');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign out on this phone' })).toBeVisible();
  await ctx.close();
});

test('CK-128 FR-1112 Blood sugar shortcut sets limits; -5 is refused', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule');
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.locator('label', { hasText: 'Other' }).click();
  await page.getByRole('button', { name: 'Use Blood sugar (mg/dL, 20 to 600)' }).click();
  await expect(page.getByLabel('Unit (optional)')).toHaveValue('mg/dL');
  await expect(page.getByLabel('Lowest (optional)')).toHaveValue('20');
  await expect(page.getByLabel('Highest (optional)')).toHaveValue('600');
  await page.getByLabel('Name').fill('Sugar QA');
  await axe(page, 'sugar-form');
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page.getByRole('link', { name: /Sugar QA/ })).toBeVisible();

  await page.goto('/');
  const section = page.getByRole('region', { name: 'Sugar QA today' });
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Sugar QA', exact: true })
    .click();
  await page.getByLabel('Sugar QA (mg/dL)').fill('-5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Enter 20 to 600 mg/dL.')).toBeVisible();
  // FR-219: changing the field clears the old error.
  await page.getByLabel('Sugar QA (mg/dL)').fill('120');
  await expect(page.getByText('Enter 20 to 600 mg/dL.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(section.getByRole('list', { name: 'Sugar QA entries' })).toContainText('120 mg/dL');
  await ctx.close();
});

test('CK-40 IMP-049 an overdue dose: red band and chip, in light and dark, axe clean', async ({
  browser,
}) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    const ctx = await browser.newContext({
      serviceWorkers: 'block',
      storageState: OWNER_STATE,
      colorScheme,
    });
    const page = await ctx.newPage();
    // Make one open dose 40 minutes late; the screen works out overdue from the time.
    await page.route('**/api/today', async (r) => {
      const res = await r.fetch();
      const body = await res.json();
      const at = new Date(Date.now() - 40 * 60_000).toISOString();
      body.doses = [
        {
          itemId: 'x-overdue',
          kind: 'medicine',
          name: 'Late pills',
          doseText: null,
          usualBy: null,
          unit: null,
          range: null,
          hhmm: '00:00',
          at,
          state: 'overdue',
          record: null,
        },
        ...body.doses,
      ];
      await r.fulfill({ json: body });
    });
    await page.goto('/');
    await expect(page.getByText(/overdue/i).first()).toBeVisible();
    await axe(page, `today-overdue-${colorScheme}`);
    await ctx.close();
  }
});

test('CK-56 FR-612 Alerts says plainly when nobody would be alerted; axe clean', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/alerts');
  // Fresh e2e database: no phone has alerts on and no Telegram group is connected.
  const warning = page.getByRole('status').filter({
    hasText: 'Nobody will be alerted when a dose is late.',
  });
  await expect(warning).toBeVisible();
  await axe(page, 'alerts');
  await ctx.close();
});

test("CK-206 NFR-206 the app opens with no signal; Dad's data is never kept", async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  // Wait until the service worker controls the page and has kept the app's files.
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.reload();
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  const kept = await page.evaluate(async () => {
    const cache = await caches.open('app-files-v1');
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(kept).toContain('/index.html');
  expect(kept.some((p) => p.startsWith('/assets/index-'))).toBe(true);
  expect(kept.filter((p) => p.startsWith('/api/'))).toEqual([]);

  // No signal: the app itself still opens and says plainly that it cannot reach the server.
  await ctx.setOffline(true);
  await page.reload();
  await expect(page.getByText('No connection — try again.')).toBeVisible();
  await ctx.setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  await ctx.close();
});
