// Improvements batch 6 (P1 usability): IMP-015, 016, 017, 018, 020, 021, 044, 051, 052.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { addDays, utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
const circle = () =>
  JSON.parse(readFileSync('.wrangler/e2e/circle.json', 'utf8')) as {
    inviteUrl: string;
    pin: string;
  };
const now = () => utcToLocal(Date.now(), ZONE);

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

/** One line of text: not wrapped and not cut off. */
async function oneLine(el: Locator) {
  const m = await el.evaluate((e) => {
    const lh = parseFloat(getComputedStyle(e).lineHeight);
    return { h: e.getBoundingClientRect().height, lh, over: e.scrollWidth > e.clientWidth + 1 };
  });
  expect(m.h, 'height of one line').toBeLessThan(m.lh * 1.5);
  expect(m.over, 'text overflows its column').toBe(false);
}

async function join(page: Page, name: string) {
  const { inviteUrl, pin } = circle();
  await page.goto(inviteUrl);
  await page.getByLabel('Enter the family PIN').fill(pin);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join as a new member' }).click();
  await page.getByRole('button', { name: 'Not now' }).click(); // 007 FR-614
  await expect(page.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();
}

test('CK-035 FR-035 signed out: next steps, and a pasted link opens Join', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'How to get back in' })).toBeVisible();
  await expect(page.getByText('Enter the family PIN, then pick your name.')).toBeVisible();
  const field = page.getByLabel('Already have the link? Paste it here');
  await field.fill('hello');
  await page.getByRole('button', { name: 'Open the link' }).click();
  await expect(page.getByText(/That is not an invite link/)).toBeVisible();
  await axe(page, 'no-access-paste-error');
  await field.fill(`  ${circle().inviteUrl}  `);
  await page.getByRole('button', { name: 'Open the link' }).click();
  await expect(page.getByLabel('Enter the family PIN')).toBeVisible();
  await ctx.close();
});

test('CK-036 FR-036–FR-038 roles explained; Remove on the row; a member leaves', async ({
  browser,
}) => {
  const memberCtx = await browser.newContext();
  const member = await memberCtx.newPage();
  await join(member, 'Zainab');

  const ownerCtx = await browser.newContext({ storageState: OWNER_STATE });
  const owner = await ownerCtx.newPage();
  await owner.goto('/family');
  await expect(owner.getByRole('heading', { name: 'Who can do what' })).toBeVisible();
  await expect(owner.getByText('You are an admin.')).toBeVisible();
  // FR-036 (IMP-069): members can change the schedule and share the link too.
  await expect(owner.getByText(/change the schedule and share the invite link\./)).toBeVisible();
  await owner.getByRole('button', { name: 'Zainab: remove' }).click();
  const sheet = owner.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Remove Zainab?' })).toBeVisible();
  await axe(owner, 'remove-from-row');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await axe(owner, 'family-roles');

  await member.goto('/family');
  await expect(member.getByText('You are a member.')).toBeVisible();
  await expect(member.getByRole('button', { name: 'Zainab: remove' })).toHaveCount(0);
  await member.getByRole('button', { name: 'Leave the circle' }).click();
  const leave = member.getByRole('dialog');
  await expect(leave.getByRole('heading', { name: 'Leave the circle?' })).toBeVisible();
  await axe(member, 'leave-sheet');
  await leave.getByRole('button', { name: 'Leave the circle' }).click();
  await expect(
    member.getByRole('heading', { name: 'Ask the family for the invite link' }),
  ).toBeVisible();

  await owner.reload();
  await expect(owner.getByText('You are an admin.')).toBeVisible();
  await expect(owner.getByText('Zainab', { exact: true })).toHaveCount(0);
  // The only admin is told why they cannot leave.
  await owner.getByRole('button', { name: 'Leave the circle' }).click();
  await expect(owner.getByText(/You are the only admin/)).toBeVisible();
  await owner.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await ownerCtx.close();
  await memberCtx.close();
});

test('CK-130 FR-130 a new item with a passed time says it starts tomorrow', async ({ browser }) => {
  const t = now().hhmm;
  test.skip(t < '00:01' || t >= '23:59', 'needs a time before and after now');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule/new');
  await page.locator('label', { hasText: 'Insulin' }).click();
  await page.getByLabel('Time 1', { exact: true }).fill('00:00');
  // 002 FR-135 (IMP-075): no default; the message asks for a choice.
  await expect(
    page.getByText(
      '12:00 AM has already passed today. Choose below whether it counts today or starts tomorrow.',
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Add another time' }).click();
  await page.getByLabel('Time 2', { exact: true }).fill('23:59');
  await expect(page.getByText('11:59 PM is still today.')).toBeVisible();
  await axe(page, 'add-item-starts-tomorrow');
  // 002 FR-132 (IMP-068): the person can count today's passed dose instead.
  const choice = page.getByRole('group', { name: "Also count today's 12:00 AM dose?" });
  await expect(choice.getByLabel('No, start tomorrow')).not.toBeChecked();
  await expect(choice.getByLabel('Yes, count it today')).not.toBeChecked();
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page.getByText("Choose whether to count today's 12:00 AM dose.")).toBeVisible();
  await expect(page).toHaveURL(/\/schedule\/new$/);
  await expect(choice.getByLabel('No, start tomorrow')).toBeFocused();
  await choice.getByText('No, start tomorrow').click();
  await expect(
    page.getByText('12:00 AM has already passed today, so it starts tomorrow.'),
  ).toBeVisible();
  await choice.getByText('Yes, count it today').click();
  await expect(
    page.getByText(
      "Today's 12:00 AM dose will show on Today as overdue, so it can be given or skipped. Alerts for it start as soon as you save.", // 002 FR-138
    ),
  ).toBeVisible();
  await axe(page, 'add-item-count-today');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await ctx.close();
});

test('CK-920 FR-920 report dates: the message is under the date that is wrong', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/report');
  await page.getByLabel('To', { exact: true }).fill(addDays(now().date, 1));
  const msg = page.getByText("The To date can't be after today.");
  await expect(msg).toBeVisible();
  await expect(page.getByLabel('To', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Something in the form needs fixing.')).toHaveCount(0);
  await axe(page, 'report-date-error');
  await page.getByLabel('To', { exact: true }).fill(now().date);
  await expect(msg).toHaveCount(0);
  await ctx.close();
});

test('CK-720 FR-720/FR-721 History: go to a day; backfilling is explained', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/history');
  await expect(
    page.getByText(/You can add or fix entries on today and the 30 days before/),
  ).toBeVisible();
  const day = page.getByLabel('Go to a day');
  await day.fill(addDays(now().date, 1));
  await page.getByRole('button', { name: 'Open day' }).click();
  await expect(page.getByText('Pick today or a day before.')).toBeVisible();
  await axe(page, 'history-go-to-day');
  // The e2e chart started today, so today is the only day: it opens Today.
  await day.fill(now().date);
  await page.getByRole('button', { name: 'Open day' }).click();
  await expect(page).toHaveURL(/\/$/);
  await ctx.close();
});

test('CK-232 FR-232/FR-320/FR-321 notes on readings; one-line times; pulse on its own line', async ({
  browser,
}) => {
  test.skip(now().hhmm < '00:06', 'the 12:05 AM reading must be in the past');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Blood pressure', exact: true })
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Systolic (top)').fill('120');
  await sheet.getByLabel('Diastolic (bottom)').fill('80');
  await sheet.getByLabel('Pulse (optional)').fill('72');
  await sheet.getByLabel('Note (optional)').fill('left arm');
  await sheet.getByLabel('Time').fill('00:05');
  await axe(page, 'bp-sheet-note');
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  const row = page
    .getByRole('list', { name: 'Blood pressure readings' })
    .getByRole('listitem')
    .filter({ hasText: 'left arm' });
  await expect(row.getByText('“left arm”')).toBeVisible();
  await oneLine(row.getByText('12:05 AM', { exact: true }));
  await oneLine(row.getByText('120/80', { exact: true }));
  await oneLine(row.getByText('pulse 72', { exact: true }));

  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Urine', exact: true })
    .click();
  await page.getByRole('dialog').getByLabel('Other amount (mL)').fill('150');
  await page.getByRole('dialog').getByLabel('Note (optional)').fill('in the night');
  await page.getByRole('dialog').getByRole('button', { name: 'Add amount' }).click();
  await expect(
    page.getByRole('list', { name: 'Urine entries' }).getByText('“in the night”'),
  ).toBeVisible();

  // Every time on Today's lists fits its column on one line.
  for (const t of await page.locator('ul li .font-mono.text-title.whitespace-nowrap').all()) {
    await oneLine(t);
  }
  await axe(page, 'today-notes');
  await ctx.close();
});

test('CK-231 FR-231 the recipient name, not "Dad", in skip reasons and the band label', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.route('**/api/me', async (r) => {
    const body = await (await r.fetch()).json();
    body.circle.recipientName = 'Nani';
    await r.fulfill({ json: body });
  });
  await page.route('**/api/today', async (r) => {
    const body = await (await r.fetch()).json();
    body.doses = [
      {
        itemId: 'x-open',
        kind: 'medicine',
        name: 'Open pills',
        doseText: null,
        usualBy: null,
        unit: null,
        range: null,
        hhmm: '00:00',
        at: new Date(Date.now() - 5 * 60_000).toISOString(),
        state: 'due',
        record: null,
      },
      ...body.doses,
    ];
    await r.fulfill({ json: body });
  });
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'How Nani is doing today' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip Open pills 12:00 AM' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Nani refused' })).toBeVisible();
  await expect(sheet.getByText(/Dad/)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await ctx.close();
});
