// Improvements batches 1–4 (improvements.md): loading, offline banner, sign-out, limits,
// and the overdue band in light and dark (IMP-049).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';

async function axe(page: Page, screen: string) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // The tab bar is fixed: scanned mid-page, a card's buttons can sit behind it, which a reader
  // scrolls past. At the bottom nothing is (the screen keeps room for the bar); then scroll back.
  await page.waitForLoadState('networkidle');
  const scrollY = await page.evaluate(() => {
    const y = window.scrollY;
    window.scrollTo(0, document.body.scrollHeight);
    return y;
  });
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await page.evaluate((y) => window.scrollTo(0, y), scrollY);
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
  await page.waitForFunction(() => !history.state?.sheet); // 003 FR-287: the sheet's step is gone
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

test('CK-40 IMP-049 FR-207 FR-251 an overdue dose: no band, a red row and chip, light and dark, axe clean', async ({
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
    const chip = page.getByText('Overdue', { exact: true }).first();
    await expect(chip).toBeVisible();
    // Owner 2026-12-14: no red band; the row is red and the chip solid red.
    await expect(page.getByRole('region', { name: 'How Dad is doing today' })).toHaveCount(0);
    const row = page.locator('li', { hasText: 'Late pills' });
    expect(await row.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
      colorScheme === 'light' ? 'rgb(252, 224, 220)' : 'rgb(63, 22, 19)',
    );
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

test('CK-511 006 FR-511, 007 FR-616 Alerts with and without a bot; a phone not receiving', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  let botReady = false;
  let who: object[] = [];
  // The real answer, with the parts this server cannot be put into by hand.
  await page.route('**/api/alerts/settings', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.telegram.botReady = botReady;
    body.coverage = { ...body.coverage, phones: 0, people: 0, telegram: false, who };
    await route.fulfill({ response: res, json: body });
  });
  const warning = page.getByRole('status').filter({ hasText: 'Nobody will be alerted' });

  // No bot: nobody is told to connect a group that cannot be connected.
  await page.goto('/alerts');
  await expect(warning).toHaveText(
    'Nobody will be alerted when a dose is late. Turn on alerts on at least one phone below.',
  );
  await expect(
    page.getByText('Telegram alerts are not set up for this app yet.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/bot token/)).toHaveCount(0);

  // A bot, no group, and one phone that stopped getting alerts.
  botReady = true;
  who = [
    {
      name: 'Sara',
      phones: 0,
      devices: [{ lastSentAt: '2026-12-06T04:15:00.000Z', notReceiving: true }],
    },
  ];
  await page.reload();
  await expect(warning).toHaveText(
    'Nobody will be alerted when a dose is late. Turn on alerts on at least one phone below, or ask an admin to connect the family Telegram group.',
  );
  await expect(page.getByRole('button', { name: 'Find my group' })).toBeVisible();
  await expect(page.getByText(/^Not receiving alerts\. Last alert sent /)).toBeVisible();
  await axe(page, 'alerts-not-receiving');
  await page.screenshot({ path: 'test-results/alerts-not-receiving.png', fullPage: true });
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

test('CK-207b FR-207 no "Nothing due yet" band on Today', async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.route('**/api/today', async (r) => {
    const body = await (await r.fetch()).json();
    const at = new Date(Date.now() + 3 * 3600_000).toISOString();
    body.doses = [
      {
        itemId: 'x-later',
        kind: 'medicine',
        name: 'Later pills',
        doseText: null,
        usualBy: null,
        unit: null,
        range: null,
        hhmm: '23:59',
        at,
        state: 'later',
        record: null,
      },
    ];
    body.yesterday = null;
    await r.fulfill({ json: body });
  });
  await page.goto('/');
  await expect(page.getByText('Later pills')).toBeVisible();
  await expect(page.getByText('Nothing due yet')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'How Dad is doing today' })).toHaveCount(0);
  await ctx.close();
});

test("CK-259b FR-259 yesterday's never-marked doses are not on Today", async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.route('**/api/today', async (r) => {
    const body = await (await r.fetch()).json();
    const prev = new Date(Date.now() - 20 * 3600_000);
    body.yesterday = {
      date: prev.toISOString().slice(0, 10),
      doses: [
        {
          itemId: 'x-missed',
          kind: 'medicine',
          name: 'Forgotten pills',
          doseText: null,
          usualBy: null,
          unit: null,
          range: null,
          hhmm: '10:00',
          at: prev.toISOString(),
          state: 'overdue',
          record: null,
          missed: true,
        },
      ],
    };
    await r.fulfill({ json: body });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'History' })).toBeVisible();
  await expect(page.getByText('Forgotten pills')).toHaveCount(0);
  await expect(page.getByText('Still open from yesterday')).toHaveCount(0);
  await expect(page.getByText(/Not marked yesterday/)).toHaveCount(0);
  await ctx.close();
});
