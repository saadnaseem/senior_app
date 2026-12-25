// Today, a past day and the forms, 2026-12-24: which insulin (IMP-316), one pattern for the reading
// sheets (IMP-227), a unit that changed (IMP-214), as-needed medicines in one place (IMP-232), days
// outside the chart (IMP-230), the Stop button (IMP-231), names of buttons (IMP-236).
// Runs on the clock server after clock.spec.ts, on its chart, from Tuesday 3 November 2026.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { bpDayParts, bpPartLine, type BpPoint } from '../../src/shared/trends';
import { localToUtc } from '../../src/shared/tz';

const ZONE = 'America/New_York';
const [TUE, WED, THU] = ['2026-11-03', '2026-11-04', '2026-11-05'] as const;
const at = (date: string, hhmm: string) => localToUtc(date, hhmm, ZONE);

async function phone(browser: Browser, now: number) {
  const ctx = await browser.newContext({
    storageState: '.wrangler/e2e-clock/owner.json',
    timezoneId: ZONE,
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const r = await page.request.post('/api/e2e/clock', {
    data: { now: new Date(now).toISOString() },
  });
  expect(r.status()).toBe(200);
  return { ctx, page };
}
async function add(page: Page, item: object) {
  const r = await page.request.post('/api/schedule', { data: item });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()) as { id: string; version: number };
}
async function axe(page: Page, screen: string) {
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${screen}: ${v.id}`)).toEqual([]);
}
/** The sheet is closed, and its step in the history is gone (003 FR-287): safe to open a page. */
const closed = async (page: Page) => {
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForFunction(() => !(history.state as { sheet?: boolean } | null)?.sheet);
};
const top = async (l: ReturnType<Page['getByLabel']>) => (await l.boundingBox())!.y;

test('CK-316 FR-104 an insulin is asked for by the name on its pen; an old "Insulin" is left as it is', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(TUE, '10:00'));
  for (const [name, dose] of [
    ['Lantus', '10 units'],
    ['Humalog', '4 units'],
  ] as const) {
    await page.goto('/schedule/new');
    await page.locator('label', { hasText: 'Insulin' }).click();
    const field = page.getByLabel('Name on the pen');
    await expect(field).toHaveValue('');
    await page.getByLabel('Time 1', { exact: true }).fill('21:00');
    await page.getByRole('button', { name: 'Add to the schedule' }).click();
    await expect(page.getByText(/Type the name on the insulin pen/)).toBeVisible();
    await expect(field).toBeFocused();
    await expect(page.getByRole('checkbox', { name: 'High-alert medicine' })).toBeChecked();
    await axe(page, 'insulin form');
    await field.fill(name);
    await page.getByLabel('Dose (optional)').fill(dose);
    await page.getByRole('button', { name: 'Add to the schedule' }).click();
    await expect(page).toHaveURL(/\/schedule$/);
  }
  await page.goto('/');
  const doses = page.getByRole('list', { name: "Today's doses" }).getByRole('listitem');
  await expect(doses.filter({ hasText: 'Lantus' })).toContainText('10 units');
  await expect(doses.filter({ hasText: 'Humalog' })).toContainText('4 units');
  // High-alert under its own name: early, it asks and Cancel leads (003 FR-273).
  await page.getByRole('button', { name: 'Given: Lantus 9:00 PM' }).click();
  await expect(page.getByRole('dialog')).toContainText('Lantus is a high-alert medicine.');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await closed(page);

  const old = await add(page, { kind: 'insulin', name: 'Insulin', times: ['22:00'] });
  await page.goto(`/schedule/${old.id}`);
  await expect(page.getByLabel('Name on the pen')).toHaveValue('Insulin');
  await expect(page.getByText(/^Which insulin is it\?/)).toBeVisible();
  await page.getByLabel('Dose (optional)').fill('6 units');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(page.locator(`a[href="/schedule/${old.id}"]`)).toContainText('Insulin');
  await ctx.close();
});

test('CK-231 FR-143 FR-152 Stop names the item, its note is amber; an as-needed form does not speak of every day', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(TUE, '10:30'));
  const item = await add(page, { kind: 'medicine', name: 'Stop me', times: ['21:30'] });
  await page.goto(`/schedule/${item.id}`);
  await page.getByRole('button', { name: 'Stop this item' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('still to come today')).toBeVisible();
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  await axe(page, 'stop sheet');
  await sheet.getByRole('button', { name: 'Stop Stop me' }).click();
  await expect(page).toHaveURL(/\/schedule$/);

  await page.goto('/schedule/new');
  await page.locator('label', { hasText: 'Medicine' }).click();
  await expect(page.getByText(/It repeats every day/)).toBeVisible();
  await page.getByText('As needed, like a painkiller').click();
  await expect(page.locator('main')).toContainText('For example "Paracetamol".');
  await expect(page.locator('main')).not.toContainText(
    /every day|Morning pills|set of|Everyone still gets reminders/,
  );
  await ctx.close();
});

test('CK-227 FR-349 every reading sheet: its name, Day and Time, the value, Note, Save reading', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(TUE, '11:00'));
  await add(page, { kind: 'custom', name: 'Weight', unit: 'lb', range: [50, 500], times: [] });
  await page.goto('/');
  const sheet = page.getByRole('dialog');
  for (const [button, title, value] of [
    ['Blood pressure', 'Add blood pressure', 'Systolic (top)'],
    ['Urine', 'Add urine', 'Other amount (mL)'],
    ['Weight', 'Add Weight', 'Weight (lb)'],
  ] as const) {
    await page
      .getByRole('region', { name: 'Log a reading' })
      .getByRole('button', { name: button, exact: true })
      .click();
    await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(title);
    const order = [
      sheet.getByLabel('Day', { exact: true }),
      sheet.getByLabel(/^Time/),
      sheet.getByLabel(value),
      sheet.getByLabel('Note (optional)'),
      sheet.getByRole('button', { name: 'Save reading' }),
    ];
    const tops = [];
    for (const l of order) tops.push(await top(l));
    expect(tops, title).toEqual([...tops].sort((a, b) => a - b));
    await axe(page, title);
    // A time problem is said right under the time, before the value.
    await sheet.getByLabel(/^Time/).fill('23:30');
    await sheet.getByLabel(value).fill('120');
    if (button === 'Blood pressure') await sheet.getByLabel('Diastolic (bottom)').fill('80');
    await sheet.getByRole('button', { name: 'Save reading' }).click();
    const problem = sheet.getByText('That time has not happened yet.');
    await expect(problem).toBeVisible();
    await expect(sheet.getByLabel(/^Time/)).toBeFocused();
    expect((await problem.boundingBox())!.y).toBeLessThan(await top(sheet.getByLabel(value)));
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await expect(sheet).toHaveCount(0);
  }
  await ctx.close();
});

test('CK-214 FR-1114 a reading for a day in another unit: the sheet shows that unit and waits', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(WED, '09:00'));
  const { items } = await (await page.request.get('/api/schedule')).json();
  const weight = items.find((i: { name: string }) => i.name === 'Weight');
  const edit = await page.request.put(`/api/schedule/${weight.id}`, {
    data: { version: weight.version, name: 'Weight', unit: 'kg', range: [20, 300], times: [] },
  });
  expect(edit.status()).toBe(200);
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Weight', exact: true })
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Day', { exact: true }).fill(TUE);
  await sheet.getByLabel(/^Time/).fill('12:00');
  await sheet.getByLabel('Weight (kg)').fill('72');
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet).toContainText('Weight was in lb on Tuesday, November 3. Check the number');
  await expect(sheet.getByLabel('Weight (lb)')).toHaveValue('72');
  await axe(page, 'unit changed');
  await sheet.getByLabel('Weight (lb)').fill('159');
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet).toHaveCount(0);
  const day = await (await page.request.get(`/api/history/${TUE}`)).json();
  const log = day.logs.find((l: { itemId: string }) => l.itemId === weight.id);
  expect(log.entries.map((e: { value: number; unit: string }) => [e.value, e.unit])).toEqual([
    [159, 'lb'],
  ]);
  await ctx.close();
});

test('CK-232 CK-236 FR-1311 FR-1312 FR-296 an as-needed medicine is in one place; a dose given earlier can be entered', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(WED, '14:00'));
  await add(page, {
    kind: 'medicine',
    name: 'Ibuprofen',
    times: [],
    asNeeded: { gapHours: 4, maxPerDay: 3 },
  });
  await page.goto('/');
  const card = page
    .getByRole('region', { name: 'As needed' })
    .locator('li[data-edge="medicine"]')
    .filter({ hasText: 'Ibuprofen' });
  const sheet = page.getByRole('dialog');
  await card.getByRole('button', { name: 'Given: Ibuprofen' }).click();
  await sheet.getByRole('button', { name: 'Given now' }).click();
  await expect(card).toContainText('1 today');

  // It asks; the one they mean was given this morning and not logged.
  await card.getByRole('button', { name: 'Given: Ibuprofen' }).click();
  await expect(sheet.getByRole('heading')).toHaveText('Check before giving Ibuprofen again');
  await sheet.getByRole('button', { name: 'Pick the time it was given' }).click();
  await sheet.getByLabel('Given at').fill('11:30');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toContainText('That is too close to the 2:00 PM dose');
  await sheet.getByRole('button', { name: 'Pick the time it was given' }).click();
  await sheet.getByLabel('Given at').fill('08:30');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(card).toContainText('2 today');

  // One place: both doses in its card, no second section, and buttons that name it.
  await expect(page.getByRole('heading', { name: 'Ibuprofen today' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Ibuprofen entries' })).toHaveCount(1);
  await expect(card.getByRole('button', { name: 'Edit Ibuprofen at 8:30 AM' })).toBeVisible();
  await axe(page, 'as-needed card');
  await card.getByRole('button', { name: 'Remove Ibuprofen at 8:30 AM' }).click();
  await sheet.getByRole('button', { name: 'Remove Ibuprofen' }).click();
  await expect(card).toContainText('Removed Ibuprofen at 8:30 AM.');
  await expect(card).toContainText('1 today');
  await card.getByRole('button', { name: /^Undo: put back Ibuprofen/ }).click();
  await expect(card).toContainText('2 today');
  // A past day keeps the section.
  await ctx.close();
});

test('CK-236 FR-296 last night’s open dose and tonight’s have buttons of different names', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(WED, '22:00'));
  await add(page, { kind: 'medicine', name: 'Late pill', times: ['23:50'] });
  await page.request.post('/api/e2e/clock', {
    data: { now: new Date(at(THU, '00:10')).toISOString() },
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Given: Late pill 11:50 PM, yesterday', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Given: Late pill 11:50 PM', exact: true }),
  ).toHaveCount(1);
  const names = await page
    .getByRole('main')
    .getByRole('button')
    .evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') ?? b.textContent));
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  await ctx.close();
});

test('CK-230 FR-739 a day outside the chart says why', async ({ browser }) => {
  const { ctx, page } = await phone(browser, at(THU, '10:00'));
  for (const [date, words] of [
    ['2026-12-25', 'That day has not happened yet.'],
    ['2026-10-01', 'The chart started on Fri, Oct 30, 2026.'],
  ] as const) {
    await page.goto(`/history/${date}`);
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByText('not in the care chart')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Previous day' })).toBeDisabled();
    await expect(page.getByRole('main').getByText('Back to History').last()).toBeVisible();
  }
  await ctx.close();
});

test('CK-351 FR-1306 FR-312 Undo of a removed as-needed dose asks first when another was given since', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(THU, '15:00'));
  const item = await add(page, {
    kind: 'medicine',
    name: 'Naproxen',
    times: [],
    asNeeded: { gapHours: 4, maxPerDay: 3 },
  });
  const give = async () => {
    const r = await page.request.post('/api/measurements', {
      data: { kind: 'custom', itemId: item.id, value: null },
    });
    expect(r.status(), await r.text()).toBe(201);
  };
  await give();
  await page.goto('/');
  const card = page
    .getByRole('region', { name: 'As needed' })
    .locator('li[data-edge="medicine"]')
    .filter({ hasText: 'Naproxen' });
  await card.getByRole('button', { name: 'Remove Naproxen at 3:00 PM' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove Naproxen' }).click();
  await expect(card).toContainText('Removed Naproxen at 3:00 PM.');
  // Someone gives it 20 minutes later, before the removal is undone.
  await page.request.post('/api/e2e/clock', {
    data: { now: new Date(at(THU, '15:20')).toISOString() },
  });
  await give();
  await card.getByRole('button', { name: /^Undo: put back Naproxen/ }).click();
  // Asked, with the same words as a new dose; nothing is put back yet.
  const anyway = card.getByRole('button', { name: /^Save anyway: put back Naproxen/ });
  await expect(anyway).toBeVisible();
  await expect(card).toContainText('Naproxen:');
  await expect(card).toContainText('1 today');
  await axe(page, 'undo asks');
  await anyway.click();
  await expect(card).toContainText('2 today');
  await expect(anyway).toHaveCount(0);
  await ctx.close();
});

test('CK-938 CK-940 FR-938 FR-940 the medicine list prints in place of the report; 12 items fit one sheet', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(THU, '10:00'));
  // 12 items: 2 insulins, 8 medicines of 1 to 4 times, 2 as-needed.
  const last = new Date(at(WED, '20:02')).toISOString();
  const med = (n: number, name: string, times: string[], doseText: string | null = '1 tablet') => ({
    itemId: `m${n}`,
    name,
    kind: 'medicine',
    doseText,
    times,
    asNeeded: null,
    lastGivenAt: n % 3 ? last : null,
  });
  const items = [
    { ...med(0, 'Humalog', ['08:00', '13:00', '19:00'], '4 units'), kind: 'insulin' },
    med(1, 'Metformin', ['08:00', '20:00'], '500 mg'),
    med(2, 'Amlodipine', ['08:00'], '5 mg'),
    med(3, 'Hydrochlorothiazide-and-Amiloride 5/50', ['08:00'], '1 tablet with food'),
    med(4, 'Morning pills', ['08:00']),
    med(5, 'Aspirin', ['09:00'], '75 mg'),
    med(6, 'Eye drops', ['08:00', '12:00', '16:00', '20:00'], '1 drop in each eye'),
    med(7, 'Atorvastatin', ['20:00'], '20 mg'),
    med(8, 'Night tablets', ['21:00']),
    { ...med(9, 'Lantus', ['21:00'], '10 units'), kind: 'insulin' },
    { ...med(10, 'Paracetamol', [], '500 mg'), asNeeded: { gapHours: 4, maxPerDay: 4 } },
    { ...med(11, 'Lactulose', [], '15 mL'), asNeeded: { gapHours: null, maxPerDay: null } },
  ];
  let mocked = false;
  await page.route('**/api/report/medicines', async (route) => {
    if (!mocked) return route.continue();
    const body = await (await route.fetch()).json();
    await route.fulfill({ json: { ...body, items } });
  });
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => void (window as unknown as { printed: number }).printed++;
  });

  // This chart's own list, from the server: the two insulins of CK-316 are on it by name.
  await page.goto('/report');
  const list = page.locator('article[data-medicine-list]');
  const report = page.locator('article[aria-labelledby="report-h"]');
  await expect(report).toBeVisible();
  await expect(list).toHaveCount(0);
  await page.getByRole('button', { name: 'Print medicine list' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await expect(list).toBeHidden(); // print only
  await axe(page, 'report');
  await page.emulateMedia({ media: 'print' });
  await expect(list).toBeVisible();
  await expect(report).toBeHidden();
  await expect(page.locator('main button:visible, nav:visible')).toHaveCount(0);
  await expect(list.getByRole('heading', { level: 2 })).toHaveText(/^Medicine list: /);
  await expect(list.getByRole('row').filter({ hasText: 'Lantus' })).toContainText('10 units');
  await expect(list.getByRole('row').filter({ hasText: 'Humalog' })).toContainText('9:00 PM');
  await expect(list.getByText('BP check')).toHaveCount(0);
  expect((await list.innerText()).match(/allerg|condition|phone|doctor/gi)).toBeNull();
  // The report button puts the report back on the paper.
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: 'Print or save as PDF' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(report).toBeVisible();
  await expect(list).toHaveCount(0);
  await page.emulateMedia({ media: 'screen' });

  // FR-940: 12 items.
  mocked = true;
  await page.goto('/report');
  await page.getByRole('button', { name: 'Print medicine list' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(list.getByRole('row')).toHaveCount(13);
  const row = (name: string) => list.getByRole('row').filter({ hasText: name });
  await expect(row('Eye drops').locator('span[aria-hidden]')).toHaveCount(4);
  await expect(row('Paracetamol')).toContainText(
    'As needed · at least 4 hours apart · at most 4 a day',
  );
  await expect(row('Paracetamol').locator('span[aria-hidden]')).toHaveCount(4);
  await expect(row('Lactulose').locator('span[aria-hidden]')).toHaveCount(4);
  await expect(row('Metformin')).toContainText('Wed, Nov 4, 2026, 8:02 PM');
  await expect(row('Hydrochlorothiazide')).toContainText('—');
  for (const format of ['A4', 'Letter'] as const) {
    const pdf = (await page.pdf({ format, preferCSSPageSize: false })).toString('latin1');
    expect(pdf.match(/\/Type\s*\/Page\b(?!s)/g), format).toHaveLength(1);
  }
  // And by size: A4's width (180 mm inside the margins) is under Letter's height (249 mm).
  await page.setViewportSize({ width: 680, height: 942 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(942);
  await ctx.close();
});

// Readings release (2026-12-24): the family's own urine amounts (IMP-302), the Note pick (IMP-304),
// BP by part of the day on the report (IMP-301). Last in this file, on Thursday.
test('CK-352 FR-352 NFR-301 an admin sets the urine amounts; another phone’s sheet follows and saves one in two taps', async ({
  browser,
}) => {
  const one = await phone(browser, at(THU, '10:30'));
  const two = await phone(browser, at(THU, '10:30'));
  await two.page.goto('/');
  await expect(two.page.getByRole('button', { name: 'Urine' })).toBeVisible();

  await one.page.goto('/family');
  const section = one.page.getByRole('region', { name: 'Urine amounts' });
  await expect(section).toContainText('100, 200, 300, 400 mL');
  await section.getByRole('button', { name: 'Change amounts' }).click();
  const sheet = one.page.getByRole('dialog', { name: 'Urine amounts' });
  const field = (n: number) => sheet.getByLabel(`Amount ${n} (mL)`);
  await expect(field(1)).toHaveValue('100');
  // Not rising, and one past the limit: each field says its own problem; nothing is saved.
  await field(1).fill('150');
  await field(2).fill('150');
  await field(3).fill('350');
  await field(4).fill('2001');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('More than the one before.')).toBeVisible();
  await expect(sheet.getByText('Whole number, 1 to 2,000.')).toBeVisible();
  await expect(field(2)).toBeFocused();
  await axe(one.page, 'urine amounts sheet');
  await field(2).fill('250');
  await field(4).fill('500');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await closed(one.page);
  await expect(section).toContainText('150, 250, 350, 500 mL');

  // The other phone was not reloaded: its sheet has the new four, in the set order.
  await expect
    .poll(async () => {
      await two.page.getByRole('button', { name: 'Urine' }).click();
      const names = await two.page
        .getByRole('dialog')
        .getByRole('button', { name: /^[\d,]+ mL$/ })
        .allTextContents();
      await two.page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
      await closed(two.page);
      return names;
    })
    .toEqual(['150 mL', '250 mL', '350 mL', '500 mL']);
  // NFR-301: two taps.
  await two.page.getByRole('button', { name: 'Urine' }).click();
  await two.page.getByRole('dialog').getByRole('button', { name: '350 mL' }).click();
  await expect(two.page.getByText('Saved 350 mL.')).toBeVisible();

  // One line in All activity, with who.
  await one.page.goto('/history/activity');
  await expect(
    one.page.getByText('Urine amounts changed from 100, 200, 300, 400 mL to 150, 250, 350, 500 mL'),
  ).toBeVisible();
  await one.ctx.close();
  await two.ctx.close();
});

test('CK-351 FR-351 the Note pick: the text is asked for, takes 200 characters and shows on Today', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(THU, '10:40'));
  await page.goto('/');
  const quick = page.getByRole('region', { name: 'Log a reading' });
  await quick.getByRole('button', { name: 'Add new reading type' }).click();
  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Note');
  await expect(page.getByLabel('Unit (optional)')).toHaveValue('');
  await page.getByRole('button', { name: 'Add and log it now' }).click();

  const sheet = page.getByRole('dialog', { name: 'Add Note' });
  const note = sheet.getByLabel('Note', { exact: true });
  await expect(note).toBeFocused();
  await sheet.getByRole('button', { name: 'Save note' }).click();
  await expect(sheet.getByText('Type the note.')).toBeVisible();
  await axe(page, 'note sheet');
  const text = `Ate little at lunch, slept after. ${'Ask about the new tablets. '.repeat(10)}`
    .slice(0, 200)
    .trim();
  await note.fill(`${text}${'z'.repeat(40)}`); // the field stops at 200
  const typed = await note.inputValue();
  expect([...typed].length).toBe(200);
  await expect(sheet.getByText('200/200')).toBeVisible();
  await sheet.getByRole('button', { name: 'Save note' }).click();
  await closed(page);
  await expect(page.getByText(`“${typed}”`)).toBeVisible();
  // No sideways scroll with a 200-character note.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // Already on the list: not offered again; Weight still takes 80.
  await quick.getByRole('button', { name: 'Add new reading type' }).click();
  await expect(page.getByRole('button', { name: 'Oxygen', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Note', exact: true })).toHaveCount(0);
  await ctx.close();
});

test('CK-941 FR-941 FR-909 the report gives BP for the morning and the evening, numbers only', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, at(THU, '10:50'));
  const me = (await (await page.request.get('/api/me')).json()) as {
    circle: { startDate: string };
  };
  const bp = async () => {
    const r = await page.request.get(`/api/report?from=${me.circle.startDate}&to=${THU}`);
    expect(r.status()).toBe(200);
    return ((await r.json()) as { bp: BpPoint[] }).bp;
  };
  const before = bpDayParts(await bp(), ZONE);
  // Wednesday in New York: 11:59 AM, 12:00 PM, 5:00 PM.
  for (const [hhmm, systolic, diastolic] of [
    ['11:59', 128, 82],
    ['12:00', 150, 95],
    ['17:00', 136, 88],
  ] as const) {
    const r = await page.request.post('/api/measurements', {
      data: { kind: 'bp', systolic, diastolic, takenAt: new Date(at(WED, hhmm)).toISOString() },
    });
    expect(r.status(), await r.text()).toBe(201);
  }
  const all = await bp();
  const parts = bpDayParts(all, ZONE);
  expect(parts.morning.count).toBe(before.morning.count + 1);
  expect(parts.evening.count).toBe(before.evening.count + 1);

  await page.goto('/report'); // the last 30 days: the whole chart
  const part = page.getByRole('region', { name: 'Blood pressure', exact: true });
  const morning = `Morning (before noon): ${bpPartLine(parts.morning)}`;
  const evening = `Evening (from 5 PM): ${bpPartLine(parts.evening)}`;
  await expect(part.getByText(morning, { exact: true })).toBeVisible();
  await expect(part.getByText(evening, { exact: true })).toBeVisible();
  await expect(part).toContainText(`${all.length} readings · average`);
  for (const line of [morning, evening]) expect(line).not.toMatch(/high|low|normal|abnormal/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await axe(page, 'report');
  await ctx.close();
});
