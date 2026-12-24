import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { addDays, formatHHMM, utcToLocal } from '../../src/shared/tz';
import { longDate } from '../../src/web/format';
import { ZONE } from './zone';
import { onePhoneAlerted } from './alerted';

test.describe.configure({ mode: 'serial' });

const OWNER_STATE = '.wrangler/e2e/owner.json';
const circle = () =>
  JSON.parse(readFileSync('.wrangler/e2e/circle.json', 'utf8')) as {
    inviteUrl: string;
    pin: string;
  };

async function axe(page: Page, screen: string) {
  // At the end of the page the sticky tab bar sits below the content instead of over it;
  // axe otherwise flags whichever button the bar happens to cover at this scroll position.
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

// The server's clock is real, so doses are placed around the real time in Dad's zone.
const shift = (min: number) => utcToLocal(Date.now() + min * 60_000, ZONE).hhmm;

test('CK-35 two phones: given, skip with reason and undo show on the other within 3 s', async ({
  browser,
}) => {
  const overdue = shift(-60);
  const due = shift(-5);
  const later = shift(90);

  const ownerCtx = await browser.newContext({ storageState: OWNER_STATE });
  const guestCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  const guest = await guestCtx.newPage();

  for (const data of [
    { kind: 'insulin', name: 'Insulin', doseText: '10 units', times: [overdue, later] },
    { kind: 'medicine', name: 'Morning pills', times: [due] },
  ]) {
    expect((await ownerCtx.request.post('/api/schedule', { data })).status()).toBe(201);
  }
  // A dose added after its time only counts from tomorrow (002 FR-109), so these
  // past doses would not show today. Backdate isn't possible from the API, so check
  // the rule and then work with the later dose for live updates.
  await owner.goto('/');
  await expect(owner.getByRole('list', { name: "Today's doses" })).toBeVisible();
  const rows = owner.getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(formatHHMM(later));
  // FR-207 (owner 2026-12-14): no "Nothing due yet" band.
  await expect(owner.getByText('Nothing due yet')).toHaveCount(0);
  // 003 FR-282: with nothing due, Log a reading comes before the doses.
  const quickTop = (await owner.getByRole('region', { name: 'Log a reading' }).boundingBox())!.y;
  const listTop = (await owner.getByRole('list', { name: "Today's doses" }).boundingBox())!.y;
  expect(quickTop).toBeLessThan(listTop);
  // 003 FR-223 (IMP-072): Dad's own time and place in the header.
  await expect(owner.locator('main header').first()).toContainText(/ · \d{1,2}:\d{2} [AP]M in \S/);
  await axe(owner, 'today');

  const { inviteUrl, pin } = circle();
  await guest.goto(inviteUrl);
  await guest.getByLabel('Enter the family PIN').fill(pin);
  await guest.getByRole('button', { name: 'Continue' }).click(); // FR-025
  await guest.getByLabel('Your name').fill('Bilal');
  await guest.getByRole('button', { name: 'Join as a new member' }).click();
  await guest.getByRole('button', { name: 'Not now' }).click(); // 007 FR-614
  await expect(guest.getByRole('list', { name: "Today's doses" })).toBeVisible();

  const label = `Insulin ${formatHHMM(later)}`;
  // FR-218: this dose is 90 minutes ahead, so Given asks first.
  const give = async (p: typeof owner) => {
    await p.getByRole('button', { name: `Given: ${label}` }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Yes, given now' }).click();
  };
  // FR-203 + FR-208/NFR-202: given on the guest's phone appears on the owner's within 3 s.
  const t0 = Date.now();
  await guest.getByRole('button', { name: `Given: ${label}` }).click();
  await expect(
    guest.getByRole('dialog').getByRole('heading', { name: /is not due for 1 hour/ }),
  ).toBeVisible();
  await axe(guest, 'confirm-given');
  await guest.getByRole('dialog').getByRole('button', { name: 'Yes, given now' }).click();
  await expect(owner.getByText('Bilal ·')).toBeVisible({ timeout: 3_000 });
  const ms = Date.now() - t0;
  console.log(`live update reached the other phone in ${ms} ms`);
  await expect(owner.getByText('All given today')).toBeVisible(); // FR-207: given → green

  // FR-205: undo on the owner's phone reopens it on the guest's. FR-258: it is Bilal's entry, so
  // the owner is asked first, and the reopened row says who gave it and who undid it.
  await owner.getByRole('button', { name: `Undo ${label}` }).click();
  await expect(
    owner.getByRole('dialog').getByRole('heading', { name: "Undo Bilal's entry?" }),
  ).toBeVisible();
  await owner.getByRole('dialog').getByRole('button', { name: 'Yes, undo it' }).click();
  await expect(guest.getByRole('button', { name: `Given: ${label}` })).toBeVisible({
    timeout: 3_000,
  });
  await expect(guest.locator('[data-undone]')).toContainText(
    /^Marked, then undone at \d{1,2}:\d{2} [AP]M\. Check before giving\.$/,
  );

  // FR-206 (IMP-061): a phone showing stale data taps Given after someone else recorded it:
  // it is told plainly that its tap was not saved and who gave it, and the warning stays.
  const stale = await (await guest.request.get('/api/today')).json();
  await guest.route('**/api/today', (r) => r.fulfill({ json: stale }));
  await give(owner);
  await expect(owner.getByRole('button', { name: `Undo ${label}` })).toBeVisible();
  await give(guest);
  const warning = guest.getByText(/^Not saved: Omar already recorded this at .+ Check with them/);
  await expect(warning).toBeVisible();
  await guest.unroute('**/api/today');
  await guest.waitForTimeout(1_500); // a live refresh lands; the warning must survive it
  await expect(warning).toBeVisible();
  await owner.getByRole('button', { name: `Undo ${label}` }).click();
  await expect(guest.getByRole('button', { name: `Given: ${label}` })).toBeVisible({
    timeout: 3_000,
  });

  // FR-204: skip with a reason.
  await owner.getByRole('button', { name: `Skip ${label}` }).click();
  await expect(owner.getByRole('heading', { name: `Skip ${label}?` })).toBeVisible();
  await axe(owner, 'skip-sheet');
  // FR-204 (IMP-128): no skip without a reason.
  await expect(owner.getByRole('button', { name: 'Skip this dose' })).toBeDisabled();
  await owner.getByRole('button', { name: 'Dad refused' }).click();
  await expect(owner.getByRole('button', { name: 'Skip this dose' })).toBeEnabled();
  await owner.getByRole('button', { name: 'Skip this dose' }).click();
  await expect(guest.getByText('“Dad refused”')).toBeVisible({ timeout: 3_000 });
  await expect(guest.getByText('Skipped', { exact: true })).toBeVisible();
  await axe(guest, 'today-skipped');

  // FR-206: the guest's stale screen can't record it again (button gone after live update).
  await expect(guest.getByRole('button', { name: `Given: ${label}` })).toHaveCount(0);

  // FR-209: after losing the connection, the phone catches up when it is back.
  await owner.getByRole('button', { name: `Undo ${label}` }).click();
  await expect(guest.getByRole('button', { name: `Given: ${label}` })).toBeVisible({
    timeout: 3_000,
  });
  await guestCtx.setOffline(true);
  await give(owner);
  await guestCtx.setOffline(false);
  await expect(guest.getByText('Omar ·')).toBeVisible({ timeout: 10_000 });
});

test('CK-44 urine in 3 taps with a live total; BP reading; remove', async ({ browser }) => {
  const ownerCtx = await browser.newContext({ storageState: OWNER_STATE });
  const owner = await ownerCtx.newPage();
  const otherCtx = await browser.newContext({ storageState: OWNER_STATE });
  const other = await otherCtx.newPage();
  await owner.goto('/');
  await other.goto('/');
  // 004 FR-330, 003 FR-282: no "0 mL from 0 entries"; Today leaves the empty section out.
  await expect(owner.getByRole('region', { name: 'Urine today' })).toHaveCount(0);

  // NFR-301: Add urine → 200 mL is two taps after opening Today.
  await owner
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Urine', exact: true })
    .click();
  await axe(owner, 'urine-sheet');
  await owner.getByRole('button', { name: '200 mL' }).click();
  await expect(owner.getByText('200 mL', { exact: true }).first()).toBeVisible();
  await expect(other.getByText('from 1 entry')).toBeVisible({ timeout: 3_000 });

  await owner
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Urine', exact: true })
    .click();
  await owner.getByLabel('Other amount (mL)').fill('350');
  await owner.getByRole('button', { name: 'Save reading' }).click();
  await expect(other.getByText('550 mL')).toBeVisible({ timeout: 3_000 });

  // FR-301/FR-308: BP reading with a mistake first.
  await owner
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Blood pressure', exact: true })
    .click();
  await owner.getByLabel('Systolic (top)').fill('120');
  await owner.getByLabel('Diastolic (bottom)').fill('130');
  await owner.getByRole('button', { name: 'Save reading' }).click();
  await expect(
    owner.getByText('The top number should be higher than the bottom one.'),
  ).toBeVisible();
  // 004 FR-334 (IMP-054): far-from-usual numbers ask to be checked first; changing them clears it.
  await owner.getByLabel('Systolic (top)').fill('210');
  await owner.getByLabel('Diastolic (bottom)').fill('125');
  await owner.getByLabel('Pulse (optional)').fill('72');
  await owner.getByRole('button', { name: 'Save reading' }).click();
  await expect(owner.getByText('Check the numbers: 210/125 · pulse 72.')).toBeVisible();
  await expect(owner.getByRole('button', { name: 'Yes, save 210/125 · pulse 72' })).toBeVisible();
  await axe(owner, 'bp-check');
  await owner.getByLabel('Systolic (top)').fill('132');
  await owner.getByLabel('Diastolic (bottom)').fill('84');
  await expect(owner.getByText(/^Check the numbers/)).toHaveCount(0);
  await axe(owner, 'bp-sheet');
  await owner.getByRole('button', { name: 'Save reading' }).click();
  // 004 FR-321: the pulse is on its own line.
  const otherBp = other.getByRole('list', { name: 'Blood pressure readings' });
  await expect(otherBp.getByText('132/84', { exact: true })).toBeVisible({ timeout: 3_000 });
  await expect(otherBp.getByText('pulse 72', { exact: true })).toBeVisible();
  // Check this phone once its own sheet has closed and the reading is in its list.
  await expect(owner.getByRole('button', { name: 'Save reading' })).toHaveCount(0);
  await expect(
    owner
      .getByRole('list', { name: 'Blood pressure readings' })
      .getByText('132/84', { exact: true }),
  ).toBeVisible();
  await axe(owner, 'today-readings');

  // FR-311: Remove asks first; Cancel keeps the entry.
  await owner.getByRole('button', { name: /^Remove 350 mL at/ }).click();
  const sheet = owner.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: /^Remove 350 mL at .*\?$/ })).toBeVisible();
  await axe(owner, 'remove-sheet');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(owner.getByText('from 2 entries')).toBeVisible();
  // FR-307: remove updates the total everywhere.
  await owner.getByRole('button', { name: /^Remove 350 mL at/ }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Remove 350 mL' }).click();
  await expect(other.getByText('200 mL', { exact: true }).first()).toBeVisible({ timeout: 3_000 });
  await expect(other.getByText('from 1 entry')).toBeVisible();

  // FR-312: Undo puts it back, everywhere.
  await expect(owner.getByText(/^Removed 350 mL at .*\.$/)).toBeVisible();
  await axe(owner, 'undo-notice');
  await owner.getByRole('button', { name: /^Undo: put back 350 mL at/ }).click();
  await expect(other.getByText('550 mL', { exact: true })).toBeVisible({ timeout: 3_000 });
  await expect(owner.getByText(/^Removed 350 mL at/)).toHaveCount(0);

  // FR-313: Edit opens the entry filled in; saving changes it everywhere.
  await owner.getByRole('button', { name: /^Edit 132\/84 · pulse 72 at/ }).click();
  const edit = owner.getByRole('dialog');
  await expect(edit.getByLabel('Systolic (top)')).toHaveValue('132');
  await axe(owner, 'edit-sheet');
  await edit.getByLabel('Systolic (top)').fill('134');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(otherBp.getByText('134/84', { exact: true })).toBeVisible({ timeout: 3_000 });
  await expect(owner.getByText('132/84', { exact: true })).toHaveCount(0);
});

test('CK-343 FR-343 a reading from Today can go on an earlier day', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const today = utcToLocal(Date.now(), ZONE).date;
  const yesterday = addDays(today, -1);
  const start = addDays(today, -3);
  // A new family has no earlier days (the server refuses them), so the page is told the chart
  // started 3 days ago, and the save is answered here. The server's own rule is 008 FR-706.
  await page.route('**/api/me', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.circle.startDate = start;
    await route.fulfill({ response: res, json: body });
  });
  let sent: { takenAt?: string; volumeMl?: number } | null = null;
  await page.route('**/api/measurements', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { id: 'x', kind: 'urine', volumeMl: 150 } });
  });
  await page.goto('/');
  const sheet = page.getByRole('dialog');
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Urine', exact: true })
    .click();
  // The day comes first and is today unless changed.
  const day = sheet.getByLabel('Day', { exact: true });
  await expect(day).toHaveValue(today);
  await sheet.getByLabel('Other amount (mL)').fill('150');

  // A future day, and a day before the chart started, are refused.
  await day.fill(addDays(today, 1));
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet).toContainText('That day has not happened yet.');
  await day.fill(addDays(start, -1));
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet).toContainText(`Pick a day from ${longDate(start)}, when the chart started.`);
  expect(sent).toBeNull();

  // Yesterday at 9:30 AM in Dad's time: sent as that moment, and Today says where it went.
  await day.fill(yesterday);
  // A past day starts with no time, so a one-tap amount cannot save it at the clock time unseen.
  await expect(sheet.getByLabel(/^Time/)).toHaveValue('');
  await sheet.getByRole('button', { name: '200 mL' }).click();
  await expect(sheet).toContainText('Pick a time.');
  expect(sent).toBeNull();
  await sheet.getByLabel(/^Time/).fill('09:30');
  await axe(page, 'urine-sheet-day');
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  // 004 FR-348: the sentence names the amount that was saved.
  await expect(
    page
      .getByText(/^Saved \d+ mL on /)
      .filter({ hasText: `${longDate(yesterday)}. It is in History.` }),
  ).toBeVisible();
  await expect(page.getByText(`Saved ${sent!.volumeMl} mL on `)).toBeVisible();
  const at = utcToLocal(Date.parse(sent!.takenAt!), ZONE);
  expect([at.date, at.hhmm]).toEqual([yesterday, '09:30']);
  await ctx.close();
});

test('CK-346 FR-346 Add new: a reading type added from Today, then logged', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const quick = page.getByRole('region', { name: 'Log a reading' });
  await quick.getByRole('button', { name: 'Add new reading type' }).click();
  await expect(page.getByRole('heading', { name: 'Add a reading', level: 1 })).toBeVisible();
  // No times: it never reminds or alerts.
  await expect(page.getByText(/Times are in/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Pulse', exact: true }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Pulse');
  await expect(page.getByLabel('Unit (optional)')).toHaveValue('beats a minute');
  await axe(page, 'add-reading');
  await page.getByRole('button', { name: 'Add and log it now' }).click();

  // Back on Today with its entry open.
  const sheet = page.getByRole('dialog', { name: 'Add Pulse' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Pulse (beats a minute)').fill('72');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('72 beats a minute').first()).toBeVisible();
  await expect(quick.getByRole('button', { name: /Pulse/ })).toBeVisible();

  // Already on the list, so not offered again.
  await quick.getByRole('button', { name: 'Add new reading type' }).click();
  await expect(page.getByRole('button', { name: 'Oxygen', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pulse', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Dad' })).toBeVisible();
  // FR-346: it is a Schedule item from then on, where it can be stopped.
  await page.goto('/schedule');
  await expect(page.getByText('Pulse', { exact: true }).first()).toBeVisible();
  await ctx.close();
});

test('CK-54 a ringing dose: Snooze for everyone, End on this phone; Alerts screen', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const at = shift(2); // 1–2 minutes ahead: a dose added after its time only starts tomorrow
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const data = { kind: 'medicine', name: 'Evening pills', times: [at] };
  expect((await ctx.request.post('/api/schedule', { data })).status()).toBe(201);
  const label = `Evening pills ${formatHHMM(at)}`;
  await onePhoneAlerted(page); // 005 FR-415

  await page.goto('/');
  // FR-207: Snooze and End are offered only once the dose is ringing.
  await expect(page.getByRole('button', { name: `Given: ${label}` })).toBeVisible();
  await expect(page.getByRole('button', { name: `Snooze ${label} for 10 minutes` })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Snooze ${label} for 10 minutes` })).toBeVisible({
    timeout: 180_000,
  });

  await page.getByRole('button', { name: `Snooze ${label} for 10 minutes` }).click();
  await expect(page.getByText(/Snoozed by Omar until/)).toBeVisible();
  await expect(page.getByRole('button', { name: `Snooze ${label} for 10 minutes` })).toHaveCount(0);

  await page.getByRole('button', { name: `End alarm on this phone: ${label}` }).click();
  await expect(page.getByText('Alarm off on this phone', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `Given: ${label}` })).toBeVisible();
  await axe(page, 'today ringing');

  // FR-604: this phone has alerts off, so Today offers to turn them on.
  await page.getByRole('button', { name: 'Turn on alerts' }).click();
  await expect(page.getByRole('heading', { name: 'Alerts', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn on alerts' })).toBeVisible();
  await expect(page.getByText('Telegram alerts are not set up for this app yet.')).toBeVisible();
  await axe(page, 'alerts');

  await page.goto('/');
  await page.getByRole('button', { name: `Given: ${label}` }).click();
  await expect(page.getByRole('button', { name: `Undo ${label}` })).toBeVisible();
  await ctx.close();
});

test('CK-36 NFR-204: Today usable within 2 s on a slow 4G phone', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();
  const ms = Date.now() - t0;
  console.log(`today screen usable after ${ms} ms (throttled)`);
  expect(ms).toBeLessThanOrEqual(2000);
});
