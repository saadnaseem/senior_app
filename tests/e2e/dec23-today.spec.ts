// Review of 2026-12-23, Today and its sheets: the day of a picked time (IMP-252, IMP-291), Cancel
// first on an early Given (IMP-266), high zoom (IMP-265), a save that never answers (IMP-253),
// sheets that keep what was typed and close on Back (IMP-258), focus on a new screen (IMP-259).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { addDays, localToUtc, utcToLocal } from '../../src/shared/tz';
import { longDate } from '../../src/web/format';
import { layoutFaults } from './layout';
import { ZONE } from './zone';

const OWNER_STATE = '.wrangler/e2e/owner.json';
const today = utcToLocal(Date.now(), ZONE).date;

type Row = { name: string; at: string; hhmm: string; state?: string; record?: object | null };
const dose = (d: Row) => ({
  itemId: `id-${d.name}`,
  kind: 'medicine',
  doseText: '1 tablet',
  usualBy: null,
  unit: null,
  range: null,
  state: 'later',
  record: null,
  ...d,
});
const iso = (t: number) => new Date(t).toISOString();

/**
 * Today with these doses, at this moment in Dad's zone: the list and "now" come from here, so a
 * test can be just after midnight whatever the server's clock says.
 */
async function todayWith(
  browser: Browser,
  now: number,
  lists: { doses?: Row[]; yesterday?: Row[] },
) {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const body = {
    date: utcToLocal(now, ZONE).date,
    doses: (lists.doses ?? []).map(dose),
    yesterday: lists.yesterday
      ? { date: addDays(utcToLocal(now, ZONE).date, -1), doses: lists.yesterday.map(dose) }
      : null,
  };
  await page.route('**/api/today', async (r) => {
    try {
      const real = await (await r.fetch()).json();
      await r.fulfill({ json: { ...real, ...body, now: iso(now) } });
    } catch {
      // The page closed while a refresh was on its way.
    }
  });
  return { ctx, page, body };
}

/** One medicine due in `min` minutes from the real now. */
const soon = (name: string, min: number): Row => {
  const t = Math.floor(Date.now() / 60_000) * 60_000 + min * 60_000;
  return { name, at: iso(t), hhmm: utcToLocal(t, ZONE).hhmm };
};

test("CK-284 FR-284 FR-285 12:30 AM picked for last night's dose is saved after midnight", async ({
  browser,
}) => {
  const now = localToUtc(today, '00:31', ZONE);
  const at = iso(localToUtc(addDays(today, -1), '22:00', ZONE));
  const { ctx, page, body } = await todayWith(browser, now, {
    yesterday: [{ name: 'Night pills', at, hhmm: '22:00' }],
  });
  let sent: { givenAt?: string } = {};
  await page.route('**/api/doses', async (r) => {
    sent = r.request().postDataJSON();
    const d = body.yesterday!.doses[0]!;
    Object.assign(d, {
      state: 'given',
      record: { id: 'r1', status: 'given', by: 'Omar', byId: 'x', at: iso(now), reason: null },
    });
    Object.assign(d.record!, { givenAt: sent.givenAt });
    await r.fulfill({ status: 201, json: d });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^Given: Night pills/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Pick the time it was given' }).click();
  await sheet.getByLabel('Given at').fill('00:30');
  await expect(sheet).toContainText(`Dad's time, today, ${longDate(today)}.`);
  await expect(sheet).toContainText('This is after midnight, the day after the dose.');
  // A time before midnight is last night's own day.
  await sheet.getByLabel('Given at').fill('21:50');
  await expect(sheet).toContainText(`Dad's time, yesterday, ${longDate(addDays(today, -1))}.`);
  await sheet.getByLabel('Given at').fill('00:30');
  await sheet.getByRole('button', { name: 'Save time' }).click();
  await expect(sheet).toHaveCount(0);
  expect(sent.givenAt).toBe(iso(localToUtc(today, '00:30', ZONE)));
  await expect(page.getByRole('listitem').filter({ hasText: 'Night pills' })).toContainText(
    'Omar · 12:30 AM · 2 hours 30 minutes late',
  );
  await ctx.close();
});

test('CK-289 FR-289 a time still to come: the error is tied to its field', async ({ browser }) => {
  const now = localToUtc(today, '00:31', ZONE);
  const at = iso(localToUtc(addDays(today, -1), '22:00', ZONE));
  const { ctx, page } = await todayWith(browser, now, {
    yesterday: [{ name: 'Night pills', at, hhmm: '22:00' }],
  });
  await page.goto('/');
  await page.getByRole('button', { name: /^Given: Night pills/ }).click();
  const sheet = page.getByRole('dialog', { name: /Night pills/ });
  await sheet.getByRole('button', { name: 'Pick the time it was given' }).click();
  const time = sheet.getByLabel('Given at');
  await time.fill('00:50');
  await sheet.getByRole('button', { name: 'Save time' }).click();
  await expect(time).toBeFocused();
  await expect(time).toHaveAttribute('aria-invalid', 'true');
  await expect(time).toHaveAccessibleDescription(/That time has not happened yet\./);
  const r = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(r.violations.filter((v) => /serious|critical/.test(v.impact ?? ''))).toEqual([]);
  await time.fill('00:20');
  await expect(sheet.getByRole('alert')).toHaveCount(0); // FR-219
  await ctx.close();
});

test('CK-218b FR-218 an early medicine sheet starts on Cancel; a late one on Given just now', async ({
  browser,
}) => {
  const { ctx, page } = await todayWith(browser, Date.now(), {
    doses: [soon('Early pills', 180), soon('Late pills', -90)],
  });
  let posts = 0;
  await page.route('**/api/doses', (r) => (posts++, r.abort()));
  await page.goto('/');
  const sheet = page.getByRole('dialog');
  await page.getByRole('button', { name: /^Given: Early pills/ }).click();
  const cancel = sheet.getByRole('button', { name: 'Cancel' });
  await expect(cancel).toBeFocused();
  const yes = sheet.getByRole('button', { name: 'Yes, given now' });
  expect((await cancel.boundingBox())!.y).toBeLessThan((await yes.boundingBox())!.y);
  await page.keyboard.press('Enter');
  await expect(sheet).toHaveCount(0);
  expect(posts).toBe(0);
  await page.getByRole('button', { name: /^Given: Late pills/ }).click();
  await expect(sheet.getByRole('button', { name: 'Given just now' })).toBeFocused();
  await ctx.close();
});

test('CK-253 FR-256 FR-286 a save that never answers is never green, then says so', async ({
  browser,
}) => {
  const { ctx, page } = await todayWith(browser, Date.now(), {
    doses: [soon('Stalled pills', -5)],
  });
  await page.route('**/api/doses', () => {}); // no answer, ever
  await page.goto('/');
  const row = page.getByRole('listitem').filter({ hasText: 'Stalled pills' });
  const tint = () => row.evaluate((e) => getComputedStyle(e).backgroundColor);
  const before = await tint();
  await row.getByRole('button', { name: /^Given/ }).click();
  await expect(row.getByText('Saving…')).toBeVisible();
  await expect(row.locator('.bg-done-tint')).toHaveCount(0);
  await expect(row.getByRole('button')).toHaveCount(0);
  expect(await tint()).toBe(before);
  await expect(page.getByRole('alert').first()).toContainText('It may or may not have been saved', {
    timeout: 14_000,
  });
  await expect(row.getByRole('button', { name: /^Given/ })).toBeVisible();
  await ctx.close();
});

test('CK-258 FR-206 FR-287 a failed Skip keeps the sheet and the reason; Back closes it', async ({
  browser,
}) => {
  const { ctx, page } = await todayWith(browser, Date.now(), { doses: [soon('Skip pills', -5)] });
  await page.goto('/history');
  await expect(page.getByRole('heading', { name: 'History', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  const skip = page.getByRole('button', { name: /^Skip Skip pills/ });
  await skip.click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Reason').fill('Threw it up');
  await ctx.setOffline(true);
  await sheet.getByRole('button', { name: 'Skip this dose' }).click();
  await expect(sheet.getByRole('alert')).toContainText('No connection');
  await expect(sheet.getByLabel('Reason')).toHaveValue('Threw it up');
  await ctx.setOffline(false);

  // Back closes the sheet and stays on Today; the next Back goes to History.
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(skip).toBeVisible();
  // Closed with Cancel, a sheet leaves no step behind either, also after one sheet led to another.
  await skip.click();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => history.state)).toBeNull();
  await page.goBack();
  await expect(page).toHaveURL(/\/history$/);
  await ctx.close();
});

test('CK-258b FR-287 one sheet leading to another is one step for Back', async ({ browser }) => {
  const { ctx, page } = await todayWith(browser, Date.now(), { doses: [soon('Late pills', -90)] });
  await page.goto('/');
  const sheet = page.getByRole('dialog');
  await page.getByRole('button', { name: /^Given: Late pills/ }).click();
  await sheet.getByRole('button', { name: 'Pick the time it was given' }).click();
  await expect(sheet.getByLabel('Given at')).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: /^Given: Late pills/ })).toBeVisible();
  await ctx.close();
});

test('CK-288 FR-288 moving to a screen puts the focus on its heading', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Dad' })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  for (const name of ['History', 'Schedule', 'Family']) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeFocused();
  }
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Schedule' })).toBeFocused();
  await ctx.close();
});

test('CK-265 NFR-220 (NFR-004) no word is split at 195, 320 and 390 px, Normal and Largest', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const setup = await browser.newContext({ storageState: OWNER_STATE });
  const made: { id: string; version: number }[] = [];
  for (const [name, min] of [
    ['telenol', 20],
    ['Paracetamol', 25],
    ['Hydrochlorothiazide', 27],
    ['x'.repeat(38), 30],
  ] as const) {
    const t = utcToLocal(Date.now() + min * 60_000, ZONE).hhmm;
    const r = await setup.request.post('/api/schedule', {
      data: { kind: 'medicine', name, doseText: '2 tablets', times: [t] },
    });
    expect(r.status()).toBe(201);
    made.push(await r.json());
  }
  const check = async (size: string, width: number) => {
    const ctx = await browser.newContext({
      storageState: OWNER_STATE,
      viewport: { width, height: 844 },
      isMobile: false, // a mobile viewport is laid out wider than it is when something overflows
    });
    await ctx.addInitScript((s) => localStorage.setItem('care.textSize', s), size);
    const page: Page = await ctx.newPage();
    const faults: string[] = [];
    for (const path of ['/', '/schedule', `/history/${today}`, '/report']) {
      await page.goto(path);
      await expect(page.getByText('Loading…')).toHaveCount(0);
      if (path !== '/report') await expect(page.getByText('telenol').first()).toBeVisible();
      for (const f of await layoutFaults(page)) faults.push(`${size} ${width}px ${path}: ${f}`);
    }
    await ctx.close();
    return faults;
  };
  const all = await Promise.all(
    ['normal', 'largest'].flatMap((s) => [195, 320, 390].map((w) => check(s, w))),
  );
  for (const i of made)
    await setup.request.delete(`/api/schedule/${i.id}`, { data: { version: i.version } });
  await setup.close();
  expect(all.flat()).toEqual([]);
});

test('CK-258c FR-287 moving on right as a sheet closes still gets there', async ({ browser }) => {
  const { ctx, page } = await todayWith(browser, Date.now(), { doses: [soon('Skip pills', -5)] });
  await page.goto('/');
  await page.getByRole('button', { name: /^Skip Skip pills/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  // Both in one go, faster than a finger: the sheet's step is still on its way out.
  await page.evaluate(async () => {
    const press = (root: Element, text: string) =>
      [...root.querySelectorAll<HTMLElement>('a, button')]
        .find((b) => b.textContent?.trim() === text)!
        .click();
    press(document.querySelector('dialog')!, 'Cancel');
    const real = history.back.bind(history);
    await new Promise<void>((done) => {
      history.back = () => {
        real();
        press(document.querySelector('nav[aria-label="Main"]')!, 'Schedule');
        done();
      };
    });
    history.back = real;
  });
  await expect(page.getByRole('heading', { level: 1, name: 'Schedule' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/schedule$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await ctx.close();
});
