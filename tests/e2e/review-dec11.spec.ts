// Audit of 2026-12-10, first group built on 2026-12-11: the insulin early check (IMP-136), a
// reading sheet keeps its day (IMP-130), Schedule changes (IMP-142), skeleton shapes (IMP-160),
// the tab bar on short screens and the re-measure (IMP-145, IMP-162).
import { expect, test, type Page } from '@playwright/test';
import { utcToLocal } from '../../src/shared/tz';
import { longDate } from '../../src/web/format';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
const shift = (min: number) => utcToLocal(Date.now() + min * 60_000, ZONE).hhmm;
const hour = Number(utcToLocal(Date.now(), ZONE).hhmm.slice(0, 2));

test('CK-273 FR-273 insulin given early names its last dose; Cancel leads', async ({ browser }) => {
  test.skip(hour >= 20, 'needs a dose 3 hours ahead on the same day in Dad’s zone');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const at = shift(180);
  const name = 'ZZ Early insulin';
  const r = await ctx.request.post('/api/schedule', {
    data: { kind: 'insulin', name, doseText: '12 units', times: [at] },
  });
  expect(r.status()).toBe(201);
  const item = await r.json();
  await page.goto('/');
  const row = page.getByRole('listitem').filter({ hasText: name });
  await row.getByRole('button', { name: 'Given' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText(`${name} is a high-alert medicine.`);
  await expect(sheet).toContainText('Not given today or yesterday.');
  await expect(sheet).toContainText('Dose: 12 units');
  const cancel = sheet.getByRole('button', { name: 'Cancel' });
  await expect(cancel).toBeFocused();
  // Cancel is the filled button and comes before "Yes, given now", which is outlined.
  const yes = sheet.getByRole('button', { name: 'Yes, given now' });
  const [cBox, yBox] = [await cancel.boundingBox(), await yes.boundingBox()];
  expect(cBox!.y).toBeLessThan(yBox!.y);
  const bg = (l: typeof cancel) => l.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await bg(cancel)).not.toBe(await bg(yes));
  await cancel.click();
  await expect(sheet).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Given' })).toBeVisible(); // nothing recorded
  await ctx.request.delete(`/api/schedule/${item.id}`, { data: { version: item.version } });
  await ctx.close();
});

test('CK-342 FR-342 a reading sheet for an earlier day says the day and saves there', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  // A new family has no earlier days, so the page is told it is already tomorrow: today's page
  // is then an earlier day, as it is for a sheet left open over midnight.
  const day = utcToLocal(Date.now(), ZONE).date;
  await page.route(`**/api/history/${day}`, async (route) => {
    // The page may cancel and repeat this request; a cancelled one cannot be answered.
    try {
      const res = await route.fetch();
      const body = await res.json();
      body.now = new Date(Date.parse(body.now) + 86_400_000).toISOString();
      await route.fulfill({ response: res, json: body });
    } catch {
      /* cancelled by the page */
    }
  });
  await page.goto(`/history/${day}`);
  await page
    .getByRole('region', { name: 'Add a reading' })
    .getByRole('button', { name: 'Blood pressure' })
    .click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText(`Time on ${longDate(day)}`)).toBeVisible();
  await sheet.getByLabel(/Systolic/).fill('121');
  await sheet.getByLabel(/Diastolic/).fill('79');
  await sheet.getByLabel(/^Time/).fill(shift(-2));
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet).toHaveCount(0);
  await page.unroute(`**/api/history/${day}`);
  const saved = await (await ctx.request.get(`/api/history/${day}`)).json();
  expect(JSON.stringify(saved)).toContain('"systolic":121');
  await ctx.close();
});

test('CK-146 FR-146 Schedule changes: the name and a clock time on each change', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule');
  await page.getByRole('link', { name: 'Schedule changes' }).click();
  await expect(page.getByRole('heading', { name: 'Schedule changes' })).toBeVisible();
  await expect(page).toHaveTitle(/Schedule changes/);
  await expect(page.locator('main li p.text-muted').first()).toHaveText(
    /· (\w{3}, \w{3} \d{1,2}, )?\d{1,2}:\d{2} [AP]M$/,
  );
  await ctx.close();
});

test('CK-214 NFR-214 Trends loads with chart-shaped blocks', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/history');
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/api/trends**', async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole('button', { name: 'See trends' }).click();
  await expect(page.locator('[data-skeleton="chart"]')).toBeVisible();
  await expect(page.getByText('Loading…')).toBeVisible();
  release();
  await expect(page.locator('[data-skeleton]')).toHaveCount(0, { timeout: 5_000 });
  await ctx.close();
});

/** IMP-145: smallest visible text, shortest row button, and whether the tab bar covers a row. */
async function measure(page: Page) {
  return page.evaluate(() => {
    let minText = Infinity;
    for (const el of document.querySelectorAll<HTMLElement>('main *, nav *')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      const r = el.getBoundingClientRect();
      if (!own || !r.width || !r.height || el.closest('[aria-hidden="true"]')) continue;
      minText = Math.min(minText, parseFloat(getComputedStyle(el).fontSize));
    }
    let minButton = Infinity;
    for (const b of document.querySelectorAll<HTMLElement>('main li button')) {
      const r = b.getBoundingClientRect();
      if (r.height) minButton = Math.min(minButton, r.height);
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    const nav = document.querySelector('nav[aria-label="Main"]')!.getBoundingClientRect();
    const buttons = [...document.querySelectorAll<HTMLElement>('main button')];
    const last = buttons[buttons.length - 1]?.getBoundingClientRect();
    return {
      minText,
      minButton: minButton === Infinity ? null : minButton,
      covered: last ? last.bottom > nav.top + 1 : false,
    };
  });
}

test('CK-274 FR-274 tab bar on short screens; IMP-145 re-measure', async ({ browser }) => {
  const results: Record<string, unknown> = {};
  for (const [w, h] of [
    [390, 844],
    [1280, 800],
  ] as const)
    for (const size of ['normal', 'larger'] as const) {
      const ctx = await browser.newContext({
        storageState: OWNER_STATE,
        viewport: { width: w, height: h },
      });
      await ctx.addInitScript((s) => localStorage.setItem('care.textSize', s), size);
      const page = await ctx.newPage();
      for (const path of ['/', '/schedule', '/history', '/family']) {
        await page.goto(path);
        await expect(page.locator('[data-skeleton]')).toHaveCount(0, { timeout: 5_000 });
        const m = await measure(page);
        results[`${w} ${size} ${path}`] = m;
        expect(m.minText, `${w} ${size} ${path}`).toBeGreaterThanOrEqual(18);
        if (m.minButton !== null) expect(m.minButton).toBeGreaterThanOrEqual(48);
        expect(m.covered, `${w} ${size} ${path}: last button under the tab bar`).toBe(false);
      }
      await ctx.close();
    }
  console.log('IMP-145 measure', JSON.stringify(results));

  const ctx = await browser.newContext({
    storageState: OWNER_STATE,
    viewport: { width: 390, height: 400 },
  });
  const page = await ctx.newPage();
  await page.goto('/');
  const nav = page.locator('nav[aria-label="Main"]');
  await expect(nav).toHaveCSS('position', 'static');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(nav).toHaveCSS('position', 'sticky');
  await ctx.close();
});
