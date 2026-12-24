// Backlog 2026-12-10: the independent review's remaining notes on a phone
// (003 FR-265 – FR-268, 001 FR-030).
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
const MIN = 60_000;

test('CK-265 FR-265 a dose not due yet has an outlined Given; CK-267 FR-267 "you" fits one line', async ({
  browser,
}) => {
  const ahead = utcToLocal(Date.now() + 90 * MIN, ZONE);
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const made = await page.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'Backlog later pill', times: [ahead.hhmm] },
  });
  expect(made.ok()).toBe(true);
  await page.goto('/');
  const row = page.locator('li', { hasText: 'Backlog later pill' });
  await expect(row.getByText('Later', { exact: true })).toBeVisible();
  const given = row.getByRole('button', { name: /^Given:/ });
  const bg = await given.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).toBe('rgba(0, 0, 0, 0)');
  // A due or overdue dose, if there is one, keeps the solid button.
  for (const due of await page.locator('li', { hasText: /Due now|Overdue/ }).all()) {
    const b = due.getByRole('button', { name: /^Given:/ });
    if (await b.count())
      expect(await b.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(
        'rgba(0, 0, 0, 0)',
      );
  }
  // FR-267: "you 9:00 PM" is one line; "day before" may take a second.
  const you = row.getByText(/^you /);
  if (await you.count()) {
    const { h, lh, two } = await you.evaluate((e) => {
      const s = getComputedStyle(e);
      return {
        h: e.getBoundingClientRect().height,
        lh: parseFloat(s.lineHeight),
        two: e.querySelector('span') !== null,
      };
    });
    expect(h).toBeLessThanOrEqual((two ? 2 : 1) * lh + 2);
  }
  await ctx.close();
});

test('CK-266 FR-266 Today has one way to add a reading; so has the day page', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Log a reading' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add urine' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add a reading' })).toHaveCount(0);
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Urine' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Add urine' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.waitForFunction(() => !history.state?.sheet); // 003 FR-287: the sheet's step is gone
  // The circle starts today in this run, so today's own day page stands for a past one.
  await page.goto(`/history/${utcToLocal(Date.now(), ZONE).date}`);
  await expect(
    page.getByRole('region', { name: 'Add a reading' }).getByRole('button', { name: 'Urine' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add urine' })).toHaveCount(0);
  await ctx.close();
});

test('CK-268 FR-268 at Largest the tab words stop at 20px and do not touch', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('care.textSize', 'largest'));
  await page.reload();
  const nav = page.getByRole('navigation', { name: 'Main' });
  // The loading screen has a tab bar of its own: measure the one that stays.
  await page.waitForLoadState('networkidle');
  await expect(nav).toBeVisible();
  const boxes = await nav.locator('a > span').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, right: r.right, size: parseFloat(getComputedStyle(e).fontSize) };
    }),
  );
  expect(boxes).toHaveLength(4);
  for (const b of boxes) {
    expect(b.size).toBeLessThanOrEqual(20);
    expect(b.size).toBeGreaterThanOrEqual(18);
  }
  for (let i = 1; i < boxes.length; i++)
    expect(boxes[i]!.left - boxes[i - 1]!.right).toBeGreaterThanOrEqual(4);
  await page.evaluate(() => localStorage.removeItem('care.textSize'));
  await ctx.close();
});

test('CK-030 FR-030 FR-062 pages carry the CSP and run with no CSP errors', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) errors.push(m.text());
  });
  const res = await page.goto('/');
  const csp = res!.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("script-src 'self'");
  // FR-062 (IMP-137).
  const h = res!.headers();
  expect(h['strict-transport-security']).toContain('max-age=31536000');
  expect(h['permissions-policy']).toContain('camera=()');
  expect(h['cross-origin-opener-policy']).toBe('same-origin');
  expect(h['cross-origin-resource-policy']).toBe('same-origin');
  await expect(page.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await page.goto('/trends');
  await page.goto('/schedule');
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  expect(errors).toEqual([]);
  await ctx.close();
});

test('CK-725 FR-725 All activity search finds an item and Clear filters empties it', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/history/activity');
  const search = page.getByRole('searchbox', { name: 'Search' });
  await search.fill('backlog later');
  await search.press('Enter');
  const list = page.getByRole('main').getByRole('listitem');
  await expect(list.first()).toContainText('Backlog later pill');
  for (const row of await list.all()) await expect(row).toContainText(/Backlog later pill/i);
  // Scanned at the bottom, so no row sits under the fixed tab bar (a scan artifact, IMP-085).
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
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  await search.fill('zz no such words');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(search).toHaveValue('');
  await ctx.close();
});
