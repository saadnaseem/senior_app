import { execFileSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addDays, utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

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

// The e2e chart starts today, so History has one day; past days are covered by the API tests.
test('CK-84 History tab: today’s summary, the day view with its log, unknown days', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const today = utcToLocal(Date.now(), ZONE).date;

  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'History' })
    .click();
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  const days = page.getByRole('list', { name: 'Care days' });
  await expect(days.getByRole('listitem')).toHaveCount(1);
  await expect(days.getByRole('link')).toContainText('Today');
  await expect(days.getByRole('link')).toContainText(/\d+ doses?: \d+ given|No doses|none due yet/);
  await expect(page.getByRole('button', { name: 'Show older days' })).toHaveCount(0);
  await axe(page, 'history');

  // FR-710: today's row opens the Today screen.
  await days.getByRole('link').click();
  await expect(page).toHaveURL(/\/$/);

  // FR-703/FR-704: the day view lists doses and everything recorded.
  await page.goto(`/history/${today}`);
  await expect(page.getByRole('list', { name: 'Doses this day' })).toBeVisible();
  const log = page.getByRole('list', { name: 'Log' });
  await expect(log.getByRole('listitem').first()).toBeVisible();
  await expect(log).toContainText(/Marked .* given|Added urine/);
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeDisabled();
  await axe(page, 'day');

  // FR-734 (IMP-188): Undo on a day page always asks first; Cancel leaves the record.
  const undo = page
    .getByRole('list', { name: 'Doses this day' })
    .getByRole('button', { name: /^Undo / });
  if ((await undo.count()) > 0) {
    await undo.first().click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: /^Undo / })).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText(/ marked .* at \d{1,2}:\d{2} [AP]M/);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(undo.first()).toBeVisible();
    await page.waitForFunction(() => !history.state?.sheet); // 003 FR-287: the sheet's step is gone
  }

  // FR-708: a day before the chart started.
  await page.goto(`/history/${addDays(today, -1)}`);
  await expect(page.getByText('That day is not in the care chart.')).toBeVisible();
  await ctx.close();
});

test('CK-86 FR-711/FR-712: All activity from History and Recent changes, axe', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const today = utcToLocal(Date.now(), ZONE).date;
  const add = await ctx.request.post('/api/measurements', {
    data: { kind: 'urine', volumeMl: 135 },
  });
  expect(add.status()).toBe(201);

  await page.goto('/history');
  await page.getByRole('button', { name: 'All activity' }).click();
  await expect(page).toHaveURL(/\/history\/activity$/);
  await expect(page.getByRole('heading', { name: 'All activity', exact: true })).toBeVisible();
  const feed = page.getByRole('list', { name: 'All activity' });
  const line = feed.getByRole('listitem').filter({ hasText: 'Added urine 135 mL' }).first();
  await expect(line).toBeVisible();
  await expect(line).toContainText(/Omar · \w{3}, \w{3} \d{1,2}, /);
  await axe(page, 'activity');

  // FR-722: Show → Doses hides the urine line; Urine brings it back; the item list goes away.
  await page.getByLabel('Show').selectOption({ label: 'Doses' });
  await expect(feed.getByText('Added urine 135 mL')).toHaveCount(0);
  await page.getByLabel('Show').selectOption({ label: 'Urine' });
  await expect(line).toBeVisible();
  await expect(page.getByLabel('Which item')).toHaveCount(0);
  await axe(page, 'activity filtered');
  await page.getByLabel('Show').selectOption({ label: 'Everything' });

  // Each line opens its care day.
  await line.getByRole('link', { name: /^Open / }).click();
  await expect(page).toHaveURL(new RegExp(`/history/${today}$`));
  await expect(page.getByRole('list', { name: 'Log' })).toContainText('Added urine 135 mL');

  await page.goto('/schedule/changes');
  await page.getByRole('button', { name: 'See all activity' }).click();
  await expect(page.getByRole('heading', { name: 'All activity', exact: true })).toBeVisible();
  await ctx.close();
});

test('CK-94 Trends: ranges, tap to read, table view, axe', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const add = await ctx.request.post('/api/measurements', {
    data: { kind: 'urine', volumeMl: 275 },
  });
  expect(add.status()).toBe(201);

  await page.goto('/history');
  await page.getByRole('button', { name: 'See trends' }).click();
  await expect(page.getByRole('heading', { name: 'Trends', exact: true })).toBeVisible();
  const range = page.getByRole('group', { name: 'Range' });
  await expect(range.getByRole('button', { name: '30 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await range.getByRole('button', { name: '7 days' }).click();
  await expect(range.getByRole('button', { name: '7 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // FR-803 / FR-805: the urine chart reads out a tapped day in words.
  const urine = page.getByRole('region', { name: 'Urine per day' });
  // IMP-290: the only entries are today's, so there is no daily average yet.
  await expect(urine).toContainText(/[\d,]+ mL so far today/);
  await expect(urine.getByText('Tap the chart to read a value.')).toBeVisible();
  await urine.getByTestId('chart-slot').last().click();
  await expect(urine.getByText(/: [\d,]+ mL$/)).toBeVisible();

  // FR-806: the same numbers as a table.
  await urine.getByText('Show as table').click();
  await expect(urine.getByRole('table')).toContainText(/[\d,]+ mL/);

  // FR-808: no judging words anywhere on the screen.
  await expect(page.locator('main')).not.toContainText(/\b(high|low|normal|abnormal)\b/i);
  await axe(page, 'trends');
  await ctx.close();
});

test('CK-104 Doctor report: renders, prints without navigation or buttons, axe', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/history');
  await page.getByRole('button', { name: 'Doctor report' }).click();

  const doc = page.getByRole('article', { name: /Care report: Dad/ });
  await expect(doc).toBeVisible();
  await expect(doc).toContainText(
    // 010 FR-932: the zone in words ("Pacific Time"), the IANA id only as a fallback.
    /Times are Dad's local time, [^.]+\. Made .* by Omar/,
  );
  await expect(doc.getByRole('heading', { name: 'Doses', exact: true })).toBeVisible();
  await expect(doc.getByRole('heading', { name: 'Urine per day' })).toBeVisible();
  await expect(doc.getByRole('table', { name: 'Urine total per day' })).toContainText(/[\d,]+ mL/);
  const range = page.getByRole('group', { name: 'Range' });
  await range.getByRole('button', { name: '7 days' }).click();
  await expect(range.getByRole('button', { name: '7 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeEnabled();
  await expect(page.locator('main')).not.toContainText(/\b(high|low|normal|abnormal)\b/i);
  await axe(page, 'report');

  // FR-907: on paper only the report shows.
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeHidden();
  await expect(page.getByRole('group', { name: 'Range' })).toBeHidden();
  await expect(doc).toBeVisible();
  const ink = await doc.locator('h1').evaluate((el) => getComputedStyle(el).color);
  expect(ink).toBe('rgb(0, 0, 0)');
  await ctx.close();
});

test('CK-114 Export: download one ZIP of CSV files that passes unzip -t, axe', async ({
  browser,
}, info) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto('/history');
  await page.getByRole('button', { name: 'Download all data' }).click();
  await expect(page.getByRole('heading', { name: 'Export data' })).toBeVisible();
  await expect(page.locator('main')).toContainText('daily_summary.csv');
  await expect(page.locator('main')).toContainText('health information');
  await axe(page, 'export');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download all data' }).click(),
  ]);
  const today = utcToLocal(Date.now(), ZONE).date;
  expect(download.suggestedFilename()).toBe(`seniorApp-export-${today}.zip`);
  const file = info.outputPath('export.zip');
  await download.saveAs(file);
  // NFR-1002: a standard tool accepts it.
  expect(execFileSync('unzip', ['-t', file]).toString()).toContain('No errors detected');
  const list = execFileSync('unzip', ['-Z1', file]).toString();
  for (const name of [
    'doses.csv',
    'blood_pressure.csv',
    'urine.csv',
    'audit_log.csv',
    'README.txt',
  ]) {
    expect(list).toContain(`seniorApp-export-${today}/${name}`);
  }
  const urine = execFileSync('unzip', [
    '-p',
    file,
    `seniorApp-export-${today}/urine.csv`,
  ]).toString();
  expect(urine.replace(/^﻿/, '').split('\r\n')[0]).toBe(
    'date,time,volume_ml,note,recorded_by,taken_at_utc',
  );
  await expect(page.getByRole('status')).toContainText(`Saved seniorApp-export-${today}.zip`);
  await ctx.close();
});

test('CK-27b FR-110: once today’s dose is marked, "Start tomorrow" is the main choice', async ({
  browser,
}) => {
  const hour = Number(utcToLocal(Date.now(), ZONE).hhmm.slice(0, 2));
  test.skip(hour >= 22, 'the moved dose would cross midnight in Dad’s zone');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const first = utcToLocal(Date.now() + 40 * 60_000, ZONE).hhmm;
  const moved = utcToLocal(Date.now() + 80 * 60_000, ZONE).hhmm;
  const add = await page.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'Test pills', times: [first] },
  });
  expect(add.status()).toBe(201);
  const today = await (await page.request.get('/api/today')).json();
  const dose = today.doses.find((d: { name: string }) => d.name === 'Test pills');
  const given = await page.request.post('/api/doses', {
    data: { itemId: dose.itemId, at: dose.at, status: 'given' },
  });
  expect(given.status()).toBe(201);

  await page.goto('/schedule');
  await page.getByRole('link', { name: /Test pills/ }).click();
  await page.getByLabel('Time 1', { exact: true }).fill(moved);
  await page.getByRole('button', { name: 'Save changes' }).click();
  const choices = page.getByRole('region', { name: 'When should this change start?' });
  await expect(choices).toContainText('already marked, so starting now could add another dose');
  await expect(choices.getByRole('button').first()).toHaveText('Start tomorrow');
  await expect(choices.getByRole('button', { name: 'Start now' })).toBeInViewport();
  await axe(page, 'when-to-start');
  await choices.getByRole('button', { name: 'Start tomorrow' }).click();
  await expect(page.getByRole('link', { name: /Test pills/ })).toContainText(
    'new times start tomorrow',
  );
  await ctx.close();
});
