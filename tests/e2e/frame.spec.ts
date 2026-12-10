// 003 NFR-210 to NFR-213 (IMP-097 to IMP-100): the frame stays up while loading, earlier content
// stays while refreshing, nothing jumps, and moves are timed.
import { expect, test, type Page } from '@playwright/test';
import { formatHHMM, utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
const MIN = 60_000;
const local = (msFromNow: number) => utcToLocal(Date.now() + msFromNow, ZONE);
const hold = (page: Page, pattern: string, ms: number) =>
  page.route(pattern, async (r) => {
    await new Promise((ok) => setTimeout(ok, ms));
    await r.continue().catch(() => {}); // the page may have moved on (a reload)
  });
const tabBar = (page: Page) => page.getByRole('navigation', { name: 'Main' });

test('CK-210 NFR-210 heading and tab bar stay up during start, reload and a screen file load', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();

  // Start on History with "who am I" held back: tab bar, History heading, skeleton rows.
  await hold(page, '**/api/me', 1_500);
  await page.goto('/history');
  await expect(tabBar(page)).toBeVisible({ timeout: 1_000 });
  await expect(tabBar(page).getByRole('link', { name: 'History' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await expect(page.locator('[data-skeleton] li')).toHaveCount(3);
  await expect(page.getByText('Loading…')).toBeVisible();
  await expect(page.locator('[data-skeleton]')).toHaveCount(0, { timeout: 5_000 });

  // A reload of Today: the tab bar and a grey bar where the name goes.
  await page.goto('/');
  await expect(
    page
      .getByRole('list', { name: "Today's doses" })
      .or(page.getByText(/Nothing/))
      .first(),
  ).toBeVisible();
  await page.reload();
  await expect(tabBar(page)).toBeVisible({ timeout: 1_000 });
  await expect(page.locator('[data-heading-skeleton]')).toBeVisible();
  await page.unroute('**/api/me');

  // A screen whose file is still loading (Trends is not loaded ahead): the frame, not a blank.
  const trendsFile = page.waitForRequest(/\/assets\/trends-.*\.js$/);
  await page.goto('/history');
  await expect(page.locator('[data-skeleton]')).toHaveCount(0, { timeout: 5_000 });
  await hold(page, '**/assets/trends-*.js', 1_500);
  await page.evaluate(() => {
    history.pushState(null, '', '/trends');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await trendsFile;
  await expect(tabBar(page)).toBeVisible();
  await expect(tabBar(page).getByRole('link', { name: 'History' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.locator('[data-skeleton]')).toBeVisible();
  await expect(page.locator('[data-skeleton]')).toHaveCount(0, { timeout: 5_000 });
  await ctx.close();
});

test('CK-211 NFR-211 after a saved change, History shows its earlier content with Updating…', async ({
  browser,
}) => {
  const ahead = local(10 * MIN);
  test.skip(ahead.date !== local(0).date, 'the dose would fall tomorrow in Dad’s zone');
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/');
  expect(
    (
      await page.request.post('/api/schedule', {
        data: { kind: 'medicine', name: 'Frame QA', times: [ahead.hhmm] },
      })
    ).status(),
  ).toBe(201);
  await page.reload();
  await tabBar(page).getByRole('link', { name: 'History' }).click();
  await expect(page.locator('[data-skeleton]')).toHaveCount(0, { timeout: 5_000 });
  const firstDay = (await page.locator('main a').first().textContent()) ?? '';
  await tabBar(page).getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: `Given: Frame QA ${formatHHMM(ahead.hhmm)}` }).click();
  await expect(page.locator('li', { hasText: 'Frame QA' }).getByText(/ · \d/)).toBeVisible();

  await hold(page, '**/api/history', 1_500);
  await tabBar(page).getByRole('link', { name: 'History' }).click();
  await expect(page.locator('[data-updating]')).toBeVisible({ timeout: 500 });
  await expect(page.locator('[data-skeleton]')).toHaveCount(0);
  await expect(page.locator('main a').first()).toHaveText(firstDay);
  await expect(page.locator('[data-updating]')).toHaveCount(0, { timeout: 5_000 });
  await expect(page.locator('main a').first()).not.toHaveText(firstDay); // the fresh answer
  await ctx.close();
});

test('CK-212 NFR-212 first visits do not jump; CK-213 NFR-213 moves are timed and sent', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    (window as unknown as { cls: number }).cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[])
        if (!e.hadRecentInput) (window as unknown as { cls: number }).cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  const page = await ctx.newPage();
  await hold(page, '**/api/**', 400); // about a Karachi round trip
  await page.goto('/');
  await expect(page.locator('[data-skeleton]')).toHaveCount(0, { timeout: 5_000 });
  await page.waitForTimeout(3_500); // tab files load quietly
  const shifts: Record<string, number> = {};
  shifts.today = await page.evaluate(() => (window as unknown as { cls: number }).cls);
  for (const name of ['History', 'Schedule', 'Family']) {
    const before = await page.evaluate(() => (window as unknown as { cls: number }).cls);
    await tabBar(page).getByRole('link', { name }).click();
    await expect(page.locator('[data-skeleton]')).toHaveCount(0, { timeout: 5_000 });
    await page.waitForTimeout(300);
    shifts[name] = (await page.evaluate(() => (window as unknown as { cls: number }).cls)) - before;
  }
  console.log('layout shift', JSON.stringify(shifts));
  for (const v of Object.values(shifts)) expect(v).toBeLessThan(0.1);

  const measures = await page.evaluate(() =>
    performance
      .getEntriesByType('measure')
      .filter((m) => m.name.startsWith('care:'))
      .map((m) => [m.name, Math.round(m.duration)]),
  );
  console.log('timings', JSON.stringify(measures));
  const names = measures.map(([n]) => n);
  for (const n of [
    'care:boot',
    'care:to:today',
    'care:to:history',
    'care:to:schedule',
    'care:to:family',
  ])
    expect(names).toContain(n);

  // Going to the background sends them.
  await page.unroute('**/api/**');
  const sent = page.waitForResponse((r) => r.url().endsWith('/api/timings'));
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect((await sent).status()).toBe(204);
  await ctx.close();
});
