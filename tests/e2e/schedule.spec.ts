import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { ZONE } from './zone';
import { careDate, formatHHMM, viewerTime } from '../../src/shared/tz';

// FR-121: what the owner's New York phone shows beside one of Dad's times today.
const phoneSees = (hhmm: string) => {
  const v = viewerTime(careDate(Date.now(), ZONE), hhmm, ZONE, 'America/New_York');
  const day = v.dayShift === -1 ? 'day before' : v.dayShift === 1 ? 'next day' : '';
  return `you ${formatHHMM(v.hhmm)}${day}`;
};

test.describe.configure({ mode: 'serial' });

const ORIGIN = `http://localhost:${process.env.E2E_PORT ?? 8788}`;
const OWNER_STATE = '.wrangler/e2e/owner.json'; // written by join.spec.ts
const circle = () =>
  JSON.parse(readFileSync('.wrangler/e2e/circle.json', 'utf8')) as {
    inviteUrl: string;
    pin: string;
  };

// Dad's zone is picked per run (zone.ts) so it is late morning there on the server's real clock:
// the 08:00 dose is past, 20:00 ahead. The phones' own clocks are pinned for the screens that read them.
const DAD_10AM = new Date('2026-12-06T10:00:00+05:00');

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
  expect(r.passes.length, `${screen}: axe ran too few checks`).toBeGreaterThanOrEqual(5);
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${screen}: ${v.id} ${v.help}`)).toEqual([]);
}

function watchOrigins(context: BrowserContext) {
  const foreign: string[] = [];
  context.on('request', (req) => {
    const u = new URL(req.url());
    if (u.protocol.startsWith('http') && u.origin !== ORIGIN) foreign.push(req.url());
  });
  return foreign;
}

test('CK-27/CK-28 add, share, edit with warning, conflict, stop, recent changes', async ({
  browser,
}) => {
  // The owner's phone is in New York, so Dad's times get a "you" line (FR-112).
  const ownerCtx = await browser.newContext({
    storageState: OWNER_STATE,
    timezoneId: 'America/New_York',
  });
  const guestCtx = await browser.newContext({ timezoneId: ZONE });
  const foreign = [...watchOrigins(ownerCtx), ...watchOrigins(guestCtx)];
  const owner = await ownerCtx.newPage();
  const guest = await guestCtx.newPage();
  await owner.clock.setFixedTime(DAD_10AM);
  await guest.clock.setFixedTime(DAD_10AM);

  // FR-115: empty state.
  await owner.goto('/schedule');
  await expect(owner.getByRole('heading', { name: 'Nothing on the schedule yet' })).toBeVisible();
  await expect(owner.getByText('Your time is shown under each.')).toBeVisible();
  await axe(owner, 'schedule-empty');

  // FR-104: medicine needs a typed name.
  await owner.getByRole('button', { name: "Add Dad's first item" }).click();
  await owner.locator('label', { hasText: 'Medicine' }).click();
  await expect(owner.getByRole('radio', { name: 'Medicine' })).toBeChecked();
  await expect(owner.getByLabel('Name')).toHaveValue('');
  await owner.getByLabel('Time 1', { exact: true }).fill('08:00');
  await owner.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(owner.getByText('Give this set of medicines a name')).toBeVisible();

  // FR-103/FR-104 (IMP-316): insulin asks for the name on the pen. NFR-101: one screen.
  const started = Date.now();
  await owner.locator('label', { hasText: 'Insulin' }).click();
  await expect(owner.getByRole('radio', { name: 'Insulin' })).toBeChecked();
  await expect(owner.getByLabel('Name on the pen')).toHaveValue('');
  await owner.getByLabel('Name on the pen').fill('Insulin');
  await owner.getByRole('button', { name: 'Add another time' }).click();
  await owner.getByLabel('Time 2', { exact: true }).fill('20:00');
  await owner.getByLabel('Dose (optional)').fill('10 units');
  await owner.getByLabel('Usually done by (optional)').fill('Mom');
  await axe(owner, 'item-form');
  // 002 FR-135 (IMP-075): 8:00 AM has passed (late morning in Dad's zone), so the person chooses.
  await owner
    .getByRole('group', { name: "Also count today's 8:00 AM dose?" })
    .getByText('No, start tomorrow')
    .click();
  await owner.getByRole('button', { name: 'Add to the schedule' }).click();

  // FR-101/FR-112: timetable rows with the owner's own time.
  const morning = owner.getByRole('link', { name: /^8:00 AM/ });
  await expect(morning).toContainText(phoneSees('08:00'));
  await expect(owner.getByRole('link', { name: /^8:00 PM/ })).toContainText(phoneSees('20:00'));
  await expect(morning).toContainText('10 units · usually Mom');
  expect((Date.now() - started) / 1000).toBeLessThan(30);
  await axe(owner, 'schedule');

  // A second phone joins and sees the same schedule (FR-103), with no "you" line (same zone).
  const { inviteUrl, pin } = circle();
  await guest.goto(inviteUrl);
  await guest.getByLabel('Enter the family PIN').fill(pin);
  await guest.getByRole('button', { name: 'Continue' }).click(); // FR-025
  await guest.getByLabel('Your name').fill('Ayesha');
  await guest.getByRole('button', { name: 'Join as a new member' }).click();
  await guest.getByRole('button', { name: 'Not now' }).click(); // 007 FR-614
  await guest.getByRole('link', { name: 'Schedule' }).click();
  await expect(guest.getByRole('link', { name: /^8:00 PM/ })).toContainText('10 units');
  await expect(guest.getByText('you ', { exact: false })).toHaveCount(0);

  // The owner opens the item before Ayesha changes it (sets up FR-111).
  await morning.click();
  await expect(owner.getByRole('heading', { name: 'Edit Insulin' })).toBeVisible();

  // FR-110: moving tonight's 20:00 to 07:00 warns first.
  await guest.getByRole('link', { name: /^8:00 PM/ }).click();
  await guest.getByLabel('Time 2', { exact: true }).fill('07:00');
  await guest.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    guest.getByRole('heading', { name: 'When should this change start?' }),
  ).toBeVisible();
  await expect(
    guest.getByText(
      'It changes what is left of Insulin today. Still to come today now: 8:00 PM. After the change: nothing.',
    ),
  ).toBeVisible();
  // Nothing of this item is marked today, so "Start now" is the main (first) choice.
  const choices = guest.getByRole('region', { name: 'When should this change start?' });
  await expect(choices.getByRole('button').first()).toHaveText('Start now');
  await axe(guest, 'today-change');
  await guest.getByRole('button', { name: 'Start now' }).click();
  await expect(guest.getByRole('link', { name: /^7:00 AM/ })).toBeVisible();
  await expect(guest.getByRole('link', { name: /^8:00 PM/ })).toHaveCount(0);

  // FR-111: the owner's stale form is refused and refreshed.
  await owner.getByLabel('Dose (optional)').fill('12 units');
  await owner.getByRole('button', { name: 'Save changes' }).click();
  await expect(owner.getByText("Someone just changed this — here's the latest.")).toBeVisible();
  await expect(owner.getByLabel('Time 1', { exact: true })).toHaveValue('07:00');
  await expect(owner.getByLabel('Dose (optional)')).toHaveValue('10 units');
  await owner.getByLabel('Dose (optional)').fill('12 units');
  await owner.getByRole('button', { name: 'Save changes' }).click();
  await expect(owner.getByRole('link', { name: /^7:00 AM/ })).toContainText('12 units');

  // FR-106: stop with a named confirmation.
  await owner.getByRole('link', { name: /^7:00 AM/ }).click();
  await owner.getByRole('button', { name: 'Stop this item' }).click();
  await expect(owner.getByRole('heading', { name: 'Stop Insulin?' })).toBeVisible();
  await axe(owner, 'stop-sheet');
  await owner.getByRole('dialog').getByRole('button', { name: 'Stop Insulin' }).click();
  await expect(owner.getByRole('heading', { name: 'Nothing on the schedule yet' })).toBeVisible();

  // FR-108: recent changes, newest first, with who and what.
  await owner.getByRole('link', { name: 'Schedule changes' }).click();
  const items = owner.getByRole('listitem');
  await expect(items).toHaveText([
    /^Omar stopped Insulin/,
    /^Omar changed Insulin: dose “10 units” → “12 units”/,
    /^Ayesha changed Insulin: times 8:00 AM, 8:00 PM → 7:00 AM, 8:00 AM/,
    /^Omar added Insulin/,
  ]);
  await axe(owner, 'changes');

  expect(foreign).toEqual([]);
});

test('CK-29 NFR-104: Schedule usable within 2 s on a slow 4G phone', async ({ browser }) => {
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
  await page.goto('/schedule', { waitUntil: 'commit' });
  await expect(page.getByRole('button', { name: "Add Dad's first item" })).toBeEnabled();
  const ms = Date.now() - t0;
  console.log(`schedule screen usable after ${ms} ms (throttled)`);
  expect(ms).toBeLessThanOrEqual(2000);
});
