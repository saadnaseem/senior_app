// Audit and daily review of 2026-12-10 (improvements IMP-146 to IMP-160): Blood sugar with nothing
// scheduled, the Stop sheet, Discard changes, errors that clear, destructive sheets start on
// Cancel, Undo away from Change time, the alerts card button, the invite link while loading.
import { expect, test, type Page } from '@playwright/test';
import { utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
const MIN = 60_000;
const local = (msFromNow: number) => utcToLocal(Date.now() + msFromNow, ZONE);

type Item = { id: string; name: string; kind: string; unit: string | null; version: number };

async function items(page: Page): Promise<Item[]> {
  return (await (await page.request.get('/api/schedule')).json()).items;
}

async function stop(page: Page, i: Item) {
  const r = await page.request.delete(`/api/schedule/${i.id}`, { data: { version: i.version } });
  expect(r.ok()).toBe(true);
}

test('CK-341 FR-341 Blood sugar can be logged with nothing scheduled', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  // Earlier specs may have added a sugar item: take them off so the first-use path runs.
  for (const i of await items(page))
    if (i.kind === 'custom' && (i.unit ?? '').toLowerCase() === 'mg/dl') await stop(page, i);
  // A stopped item with entries today stays in Log a reading, so remove those entries too.
  const before = await (await page.request.get('/api/today')).json();
  for (const l of before.logs as { unit: string | null; entries: { id: string }[] }[])
    if ((l.unit ?? '').toLowerCase() === 'mg/dl')
      for (const e of l.entries) {
        const r = await page.request.delete(`/api/measurements/${e.id}`, { data: {} });
        expect(r.ok(), `${r.status()} ${await r.text()}`).toBe(true);
      }
  await page.reload();

  const quick = page.getByRole('region', { name: 'Log a reading' });
  await quick.getByRole('button', { name: 'Blood sugar' }).click();
  await page.getByLabel('Blood sugar (mg/dL)').fill('123');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('123', { exact: false }).first()).toBeVisible();

  // One anytime item, no times, so it never alerts; a second tap reuses it.
  const sugar = (await items(page)).filter((i) => (i.unit ?? '').toLowerCase() === 'mg/dl');
  expect(sugar).toHaveLength(1);
  expect(sugar[0]).toMatchObject({ name: 'Blood sugar', kind: 'custom' });
  // The button is now the item's own (FR-254) and there is still exactly one.
  await expect(quick.getByRole('button', { name: 'Blood sugar' })).toHaveCount(1);

  // History, Trends and the report read it like any Other item (012).
  const today = await (await page.request.get('/api/today')).json();
  const log = today.logs.find((l: { itemId: string }) => l.itemId === sugar[0]!.id);
  expect(log.entries.map((e: { value: number }) => e.value)).toEqual([123]);
  await ctx.close();
});

test('CK-143 FR-143 FR-270 Stop sheet: one message, "Stop this item", Cancel first', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const later = local(90 * MIN);
  test.skip(later.date !== local(0).date, 'the dose would fall tomorrow in Dad’s zone');
  const r = await page.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'QA Dec10 stop', times: [later.hhmm] },
  });
  const item = (await r.json()) as Item;
  await page.goto(`/schedule/${item.id}`);
  await page.getByRole('button', { name: 'Stop this item' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(sheet.getByRole('button', { name: 'Stop this item' })).toBeVisible();
  await expect(sheet.getByText('still to come today')).toBeVisible();
  // One message box, not one per sentence.
  await expect(sheet.locator('[role="alert"], [role="status"]')).toHaveCount(1);
  await sheet.getByRole('button', { name: 'Stop this item' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await ctx.close();
});

test('CK-144 FR-144 FR-219 Add item: errors clear as fixed; typed text is not lost silently', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule/new');
  await expect(page.getByText(/Times are in .+'s time zone \(.+\)\./)).toBeVisible();
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  const kindError = page.getByText('Choose what this is.');
  await expect(kindError).toBeVisible();
  await page.locator('label', { hasText: 'Medicine' }).click();
  await expect(kindError).toHaveCount(0);

  await page.getByLabel('Name').fill('Half typed');
  // Cancel asks first; dismissing keeps the form and what was typed.
  page.once('dialog', (d) => {
    expect(d.message()).toContain('Discard changes?');
    void d.dismiss();
  });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page).toHaveURL(/\/schedule\/new$/);
  await expect(page.getByLabel('Name')).toHaveValue('Half typed');
  // Accepting leaves.
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await ctx.close();
});

test('CK-271 FR-271 FR-272 Given row: Undo away from Change time; row buttons 112px wide', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const now = local(0);
  const r = await page.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'QA Dec10 row', times: [now.hhmm], countToday: true },
  });
  const item = (await r.json()) as Item;
  await page.reload();
  const skip = page.getByRole('button', { name: /^Skip QA Dec10 row/ });
  await expect(skip).toBeVisible();
  expect((await skip.boundingBox())!.width).toBeGreaterThanOrEqual(112);
  await page.getByRole('button', { name: /^Given: QA Dec10 row/ }).click();
  const undo = page.getByRole('button', { name: /^Undo QA Dec10 row/ });
  const change = page.getByRole('button', { name: /^Change time for QA Dec10 row/ });
  await expect(undo).toBeVisible();
  const u = (await undo.boundingBox())!;
  const c = (await change.boundingBox())!;
  // At least 16px apart, on the same line or not.
  const gap = u.y >= c.y + c.height ? u.y - (c.y + c.height) : u.x - (c.x + c.width);
  expect(gap).toBeGreaterThanOrEqual(16);

  // One's own entry within 5 minutes undoes in one tap (FR-258), so no sheet here; the Stop
  // test above checks a destructive sheet's first focus.
  await undo.click();
  await expect(page.getByRole('button', { name: /^Given: QA Dec10 row/ })).toBeVisible();
  await stop(page, { ...item, version: item.version });
  await ctx.close();
});

test('CK-063 FR-063 Invite link says it is loading', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/api/circle/invite', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/invite');
  await expect(page.getByLabel('Invite link')).toHaveAttribute('placeholder', 'Loading link…');
  await expect(page.getByRole('button', { name: 'Loading link…' }).first()).toBeDisabled();
  release();
  await expect(page.getByLabel('Invite link')).toHaveValue(/\/join\//);
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeEnabled();
  await ctx.close();
});
