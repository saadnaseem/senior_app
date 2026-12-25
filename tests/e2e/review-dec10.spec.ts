// Daily review 2026-12-10: the doctor report's zone, dates and names, the Trends table toggle,
// and a day address with a date that does not exist (IMP-143).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { zoneLabel } from '../../src/shared/report';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';

async function axe(page: Page, screen: string) {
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
  expect(bad.map((v) => `${screen}: ${v.id} ${v.help}`)).toEqual([]);
}

test('CK-732 FR-732 a day address with a date that does not exist', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/history/2026-02-31');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("That date isn't valid");
  await expect(page.getByText(/isn't on the calendar/)).toBeVisible();
  await expect(page.getByText(/March/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await axe(page, 'bad-day');
  await page.getByRole('link', { name: 'Back to History' }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();

  await ctx.close();
});

// FR-732: no request for a date that does not exist. The Day screen asks nothing, but App.tsx
// startRoute checks realCareDate before prefetching the day.
test('CK-732 FR-732 no API request for a date that does not exist', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const asked: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/history\/\d/.test(r.url())) asked.push(r.url());
  });
  await page.goto('/history/2026-02-31');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("That date isn't valid");
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
  await ctx.close();
});

test('CK-932 CK-933 FR-932 FR-933 report zone in words, one date format, names keep width', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/report');
  const doc = page.getByRole('article', { name: /Care report/ });
  await expect(doc).toBeVisible();
  await expect(doc).toContainText(/Times are .+'s local time, [^.]+\. Made /);
  // Node's names may differ from the browser's: only check the id is gone when both have a name.
  if (zoneLabel(ZONE) !== ZONE) await expect(doc).not.toContainText(`(${ZONE})`);
  // "Wed, Dec 9, 2026" for the range and the made date.
  const header = await doc.locator('header').innerText();
  expect(header).toMatch(/[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{4} to [A-Z][a-z]{2}, /);
  expect(header).toMatch(/Made [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{4},/);

  // FR-933: a schedule name in its table cell is a block that wraps and keeps 8 characters.
  const add = await ctx.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'Dec10 Supercalifragilistic Pills', times: ['23:30'] },
  });
  expect(add.status()).toBe(201);
  await page.reload();
  const cell = page
    .getByRole('table', { name: 'Schedule at the end of this range' })
    .getByText('Dec10 Supercalifragilistic Pills');
  await expect(cell).toBeVisible();
  const style = await cell.evaluate((el) => {
    const s = getComputedStyle(el);
    const ch = parseFloat(s.fontSize) * 0.5;
    return { display: s.display, wrap: s.overflowWrap, minW: parseFloat(s.minWidth), ch };
  });
  expect(style.display).toBe('block');
  expect(style.wrap).toBe('anywhere');
  expect(style.minW).toBeGreaterThan(style.ch * 8 * 0.8);
  await ctx.close();
});

test('CK-842 FR-842 FR-848 Trends table toggle is a button that says Hide table', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const add = await ctx.request.post('/api/measurements', {
    data: { kind: 'urine', volumeMl: 300 },
  });
  expect(add.status()).toBe(201);
  await page.goto('/trends');
  const urine = page.getByRole('region', { name: 'Urine per day' });
  const toggle = urine.locator('summary');
  await expect(toggle).toHaveText('Show as table: Urine total per day');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const box = await toggle.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  expect(await toggle.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('2px');
  await toggle.click();
  await expect(toggle).toHaveText('Hide table: Urine total per day');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(urine.getByRole('table')).toContainText(/[\d,]+ mL/);
  await axe(page, 'trends-table-open');
  await toggle.click();
  await expect(toggle).toHaveText('Show as table: Urine total per day');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await ctx.close();
});
