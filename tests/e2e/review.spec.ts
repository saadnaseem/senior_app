// Review of 2026-12-09 (improvements IMP-074 to IMP-090): the Stop warning, a passed time that
// must be chosen, the report on a phone, the amber alerts card, tab icons, urine check, a bad
// invite while signed in, the quick reading row, outlined overdue chips, counters, Blood sugar,
// and items with the same name.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { formatHHMM, utcToLocal } from '../../src/shared/tz';
import { BAD_LINK_TEXT } from '../../src/web/format';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
const circle = () =>
  JSON.parse(readFileSync('.wrangler/e2e/circle.json', 'utf8')) as { inviteUrl: string };
const local = (msFromNow: number) => utcToLocal(Date.now() + msFromNow, ZONE);
const MIN = 60_000;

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

async function noSideways(page: Page) {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
}

async function addItem(page: Page, data: Record<string, unknown>) {
  const r = await page.request.post('/api/schedule', { data });
  expect(r.status()).toBe(201);
  return (await r.json()) as { id: string };
}

test('CK-134 FR-134 Stop never calls a dose already given "still to come"', async ({ browser }) => {
  const ahead = local(40 * MIN);
  test.skip(ahead.date !== local(0).date, 'the dose would fall tomorrow in Dad’s zone');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');

  // The review case: an item later today, marked Given early, then stopped.
  const item = await addItem(page, {
    kind: 'medicine',
    name: 'Stop given QA',
    times: [ahead.hhmm],
  });
  const today = await (await page.request.get('/api/today')).json();
  const dose = today.doses.find((d: { itemId: string }) => d.itemId === item.id);
  const given = await page.request.post('/api/doses', {
    data: { itemId: dose.itemId, at: dose.at, status: 'given' },
  });
  expect(given.status()).toBe(201);

  await page.goto(`/schedule/${item.id}`);
  await page.getByRole('button', { name: 'Stop this item' }).click();
  const sheet = page.getByRole('dialog', { name: 'Stop Stop given QA?' });
  // 002 FR-143 (daily review 2026-12-10): one message.
  await expect(sheet).toContainText(
    `The ${formatHHMM(ahead.hhmm)} dose was already given and stays on today's list.`,
  );
  await expect(sheet).not.toContainText('still to come');
  await axe(page, 'stop-sheet-given');
  await sheet.getByRole('button', { name: 'Stop this item' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  // The given dose is still on Today, as given.
  await page.goto('/');
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasText: 'Stop given QA' })
      .getByText('Given', { exact: true }),
  ).toBeVisible();

  // An unmarked dose still ahead is named.
  const open = await addItem(page, { kind: 'medicine', name: 'Stop open QA', times: [ahead.hhmm] });
  await page.goto(`/schedule/${open.id}`);
  await page.getByRole('button', { name: 'Stop this item' }).click();
  const sheet2 = page.getByRole('dialog', { name: 'Stop Stop open QA?' });
  await expect(sheet2).toContainText(
    `The ${formatHHMM(ahead.hhmm)} dose still to come today will not be on today's list.`,
  );
  await expect(sheet2).not.toContainText("Today's doses are done");
  await sheet2.getByRole('button', { name: 'Stop this item' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await ctx.close();
});

test('CK-086 FR-251 an overdue chip is solid red on a red row; FR-254 log a reading from the top', async ({
  browser,
}) => {
  const past = local(-90 * MIN);
  test.skip(past.date !== local(0).date, 'the passed time would be yesterday in Dad’s zone');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  await addItem(page, {
    kind: 'medicine',
    name: 'Overdue QA',
    times: [past.hhmm],
    countToday: true,
  });
  await page.goto('/');
  const row = page.getByRole('listitem').filter({ hasText: 'Overdue QA' });
  const chip = row.getByText('Overdue', { exact: true });
  await expect(chip).toBeVisible();
  const style = await chip.evaluate((e) => {
    const s = getComputedStyle(e);
    return { border: s.borderTopWidth, bg: s.backgroundColor, color: s.color };
  });
  // Owner 2026-12-14: no red band; the chip is solid red and the row is tinted red.
  expect(style.bg).toBe('rgb(164, 35, 28)');
  expect(style.color).toBe('rgb(255, 255, 255)');
  expect(await row.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(252, 224, 220)');

  // FR-264 (review finding 3): the overdue dose's Given button is on the first screen;
  // FR-254, FR-282: while a dose is overdue the reading buttons follow the doses.
  const given = row.getByRole('button', { name: /^Given: Overdue QA/ });
  const g = (await given.boundingBox())!;
  expect(g.y + g.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  const quick = page.getByRole('region', { name: 'Log a reading' });
  await quick.scrollIntoViewIfNeeded();
  await expect(quick).toBeVisible();
  const quickTop = (await quick.boundingBox())!.y;
  const dosesTop = (await page.getByRole('list', { name: "Today's doses" }).boundingBox())!.y;
  expect(quickTop).toBeGreaterThan(dosesTop);
  for (const b of await quick.getByRole('button').all()) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(56);
  }
  await quick.getByRole('button', { name: 'Blood pressure' }).click();
  await expect(page.getByRole('dialog', { name: 'Add a reading' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await axe(page, 'today-overdue-outlined');

  // Done: mark it so later specs see a calm day.
  await row.getByRole('button', { name: /^Skip/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Not needed today' }).click(); // FR-204
  await page.getByRole('dialog').getByRole('button', { name: /^Skip/ }).last().click();
  await ctx.close();
});

test('CK-335 FR-335 a typed urine amount over 1,000 mL asks first', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Urine' })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Add urine' });
  await sheet.getByLabel('Other amount (mL)').fill('1900');
  await sheet.getByRole('button', { name: 'Add amount' }).click();
  await expect(sheet.getByText('Check the number: 1,900 mL.')).toBeVisible();
  await axe(page, 'urine-check');
  // A new number asks again.
  await sheet.getByLabel('Other amount (mL)').fill('1800');
  await expect(sheet.getByRole('button', { name: 'Add amount' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Add amount' }).click();
  await sheet.getByRole('button', { name: 'Yes, save 1,800 mL' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('region', { name: /Urine today/ })).toContainText('1,800 mL');
  // Small amounts never ask.
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Urine' })
    .click();
  await page.getByRole('dialog').getByLabel('Other amount (mL)').fill('300');
  await page.getByRole('dialog').getByRole('button', { name: 'Add amount' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await ctx.close();
});

test('CK-931 FR-931 the report stacks on a phone; long notes wrap; headers stay whole', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const item = await addItem(page, {
    kind: 'custom',
    name: 'Report note QA',
    unit: 'kg',
    times: [],
  });
  const r = await page.request.post('/api/measurements', {
    data: {
      kind: 'custom',
      itemId: item.id,
      value: 71.5,
      note: 'W'.repeat(80),
      takenAt: new Date(Date.now() - MIN).toISOString(),
    },
  });
  expect(r.ok()).toBe(true);
  await page.goto('/report');
  const doc = page.getByRole('article', { name: /Care report/ });
  await expect(doc).toBeVisible();
  await noSideways(page);
  // Every table fits its column: nothing to scroll sideways inside the report either.
  for (const box of await doc.getByRole('region').all()) {
    const over = await box.evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(over).toBeLessThanOrEqual(1);
  }
  const doses = doc.getByRole('table', { name: 'Doses by item' });
  await expect(doses).toBeVisible();
  await expect(doses.getByRole('cell').filter({ hasText: /^\d+$/ }).first()).toBeVisible();
  // Each stacked line is labelled from its header, and the label is one word on one line.
  const label = await doses
    .locator('td[data-label="Skipped"]')
    .first()
    .evaluate((e) => getComputedStyle(e, '::before').content);
  expect(label).toContain('Skipped');
  await expect(doc.getByRole('table', { name: 'Report note QA entries' })).toContainText('71.5 kg');
  await axe(page, 'report-stacked');
  // Wider screens keep the table.
  await page.setViewportSize({ width: 900, height: 900 });
  const display = await doses.evaluate((e) => getComputedStyle(e).display);
  expect(display).toBe('table');
  const th = doses.getByRole('columnheader', { name: 'Not marked' });
  const h = await th.evaluate((e) => {
    const s = getComputedStyle(e);
    return { h: e.getBoundingClientRect().height, lh: parseFloat(s.lineHeight) };
  });
  expect(h.h).toBeLessThan(h.lh * 1.5 + 16);
  await ctx.close();
});

test('CK-613 FR-613 amber alerts card; CK-253 FR-253 tab icons', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/alerts');
  const card = page.getByRole('status').filter({ hasText: 'Alerts are off on this phone.' });
  await expect(card).toBeVisible();
  const s = await card.evaluate((e) => {
    const c = getComputedStyle(e);
    return { bg: c.backgroundColor, left: c.borderLeftWidth };
  });
  expect(s.bg).toBe('rgb(255, 233, 176)'); // due tint
  expect(s.left).toBe('6px');
  await expect(card.locator('svg')).toHaveCount(1);
  await axe(page, 'alerts-amber');

  await page.goto('/history');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const tabs = nav.getByRole('link');
  await expect(tabs).toHaveCount(4);
  for (const t of await tabs.all()) {
    await expect(t.locator('svg')).toHaveCount(1);
    expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(64);
  }
  await expect(nav.getByRole('link', { name: 'History' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'History' }).locator('svg')).toHaveAttribute(
    'fill',
    'currentColor',
  );
  await expect(nav.getByRole('link', { name: 'Today' }).locator('svg')).toHaveAttribute(
    'fill',
    'none',
  );
  await ctx.close();
});

test('CK-055 FR-055 a bad invite link on a signed-in phone says so; a good one opens Today', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/join/not-a-real-invite-token-000000');
  await expect(page.getByText(BAD_LINK_TEXT)).toBeVisible();
  await expect(page.getByText('This phone is still signed in.')).toBeVisible();
  await axe(page, 'signed-in-bad-link');
  await page.getByRole('button', { name: 'Go to Today' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await page.goto(new URL(circle().inviteUrl).pathname);
  await expect(page).toHaveURL(/\/$/);
  await ctx.close();
});

test('CK-255 FR-255 counters; CK-1113 Blood sugar choice; CK-731 same names told apart', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule/new');
  await page.locator('label', { hasText: 'Medicine' }).click();
  const name = page.getByLabel('Name');
  await name.fill('');
  await expect(page.getByText('0/40')).toBeVisible();
  await name.pressSequentially('A'.repeat(45));
  await expect(name).toHaveValue('A'.repeat(40));
  await expect(page.getByText('40 of 40. That is the longest a name can be.')).toBeVisible(); // 002 FR-148

  // FR-1113: Blood sugar is its own choice and fills the shortcut.
  await page.locator('label', { hasText: 'Blood sugar (mg/dL)' }).click();
  await expect(page.getByRole('radio', { name: 'Blood sugar (mg/dL)' })).toBeChecked();
  await expect(name).toHaveValue('Blood sugar');
  await expect(page.getByLabel('Unit (optional)')).toHaveValue('mg/dL');
  await expect(page.getByLabel('Lowest (optional)')).toHaveValue('20');
  await expect(page.getByLabel('Highest (optional)')).toHaveValue('600');
  await axe(page, 'sugar-choice');
  // Back to Other clears the sugar unit.
  await page.locator('label', { hasText: /^Other$/ }).click();
  await expect(page.getByLabel('Unit (optional)')).toHaveValue('');

  // FR-731: two items called the same are told apart in "Which item".
  await addItem(page, { kind: 'medicine', name: 'Twin QA', times: ['08:00'] });
  await addItem(page, { kind: 'medicine', name: 'Twin QA', times: ['21:00'] });
  await page.goto('/history/activity');
  const pick = page.getByLabel('Which item');
  await expect(pick.locator('option', { hasText: 'Twin QA · 8:00 AM' })).toHaveCount(1);
  await expect(pick.locator('option', { hasText: 'Twin QA · 9:00 PM' })).toHaveCount(1);
  await ctx.close();
});
