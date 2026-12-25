// IMP-294: what depends on the time of day, end to end, and requirements no test was named after.
// Runs on the second e2e server, whose clock is set here (tech-stack §8), with a chart of its own:
// Dad is in New York, from Friday 30 October 2026 over the 25-hour Sunday 1 November to Monday.
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { localToUtc } from '../../src/shared/tz';
import { onePhoneAlerted } from './alerted';

const ZONE = 'America/New_York';
const OWNER_STATE = '.wrangler/e2e-clock/owner.json';
const PIN = '482915';
const MIN = 60_000;
const [FRI, SAT, SUN, MON] = ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02'] as const;
// Kept in a file: a failed test ends its worker, and the tests after it still run.
const INVITE = '.wrangler/e2e-clock/invite.txt';
const inviteUrl = () => readFileSync(INVITE, 'utf8');

const at = (date: string, hhmm: string) => localToUtc(date, hhmm, ZONE);
const iso = (t: number) => new Date(t).toISOString();

/** Set the server's clock; it runs on from there. */
async function setNow(page: Page, t: number) {
  const r = await page.request.post('/api/e2e/clock', { data: { now: iso(t) } });
  expect(r.status()).toBe(200);
}

/** The owner's phone, in Dad's zone unless said otherwise. */
async function phone(browser: Browser, options: BrowserContextOptions = {}) {
  const ctx = await browser.newContext({
    storageState: OWNER_STATE,
    timezoneId: ZONE,
    serviceWorkers: 'block',
    ...options,
  });
  return { ctx, page: await ctx.newPage() };
}

const post = async (page: Page, path: string, data: object) => {
  const r = await page.request.post(path, { data });
  expect(r.ok(), `${path}: ${r.status()} ${await r.text()}`).toBe(true);
  return r.json();
};
const get = async (page: Page, path: string) => (await page.request.get(path)).json();
const add = (page: Page, item: object) => post(page, '/api/schedule', item);
const row = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });
const header = (page: Page) => page.locator('main header').first();

async function axe(page: Page, screen: string) {
  await page.waitForLoadState('networkidle');
  // At the bottom the tab bar covers no row; mid-page axe would flag the ones behind it.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(r.passes.length, `${screen}: axe ran too few checks`).toBeGreaterThanOrEqual(5);
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    bad.map((v) => `${screen}: ${v.id} @ ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

/** Answers a request only when told to, so what shows meanwhile can be checked. */
function gate() {
  let open = () => {};
  const passed = new Promise<void>((r) => (open = r));
  return { passed, open: () => open() };
}

// ---- Friday: an empty chart -----------------------------------------------------------------

test('CK-213 FR-213 FR-115 an empty chart says so on Today and on the Schedule, and leads on', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ timezoneId: ZONE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await setNow(page, at(FRI, '09:00'));
  const made = await post(page, '/api/setup', {
    setupCode: 'e2e-setup-code', // scripts/e2e.vars
    recipientName: 'Dad',
    timeZone: ZONE,
    adminName: 'Omar',
    pin: PIN,
  });
  writeFileSync(INVITE, made.inviteUrl);
  await ctx.storageState({ path: OWNER_STATE });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Nothing on the schedule yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Set up the schedule' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(page.getByRole('heading', { name: 'Nothing on the schedule yet' })).toBeVisible();
  await page.getByRole('button', { name: "Add Dad's first item" }).click();
  await expect(page).toHaveURL(/\/schedule\/new$/);
  await ctx.close();
});

test('CK-807 FR-807 with nothing recorded each chart says so in words, and draws nothing', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await page.goto('/trends');
  await expect(page.getByText('No readings in this range.')).toBeVisible();
  await expect(page.getByText('No urine entries in this range.')).toBeVisible();
  await expect(page.getByText('No doses were due in this range.')).toBeVisible();
  await expect(page.locator('svg[role="img"]')).toHaveCount(0);
  await ctx.close();
});

test('CK-104 FR-104 FR-142 NFR-101 insulin is added on one screen and is on the list at once', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await page.goto('/schedule/new');
  await page.locator('label', { hasText: 'Medicine' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('');
  await page.locator('label', { hasText: 'Insulin' }).click();
  await expect(page.getByLabel('Name on the pen')).toHaveValue('');
  await page.getByLabel('Name on the pen').fill('Insulin');
  await page.getByLabel('Time 1', { exact: true }).fill('10:00');
  await page.getByRole('button', { name: 'Add another time' }).click();
  await page.getByLabel('Time 2', { exact: true }).fill('20:00');
  await expect(page).toHaveURL(/\/schedule\/new$/);

  // The list's own refresh is held back: the new item is there without it.
  const later = gate();
  await page.route('**/api/schedule', async (r) => {
    if (r.request().method() === 'GET') await later.passed;
    await r.continue();
  });
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(page.getByRole('link', { name: /^10:00 AM/ })).toContainText('Insulin');
  await expect(page.getByRole('link', { name: /^8:00 PM/ })).toContainText('Insulin');
  await expect(page.getByText('Updating…')).toHaveCount(0);
  later.open();
  await ctx.close();
});

test('CK-135 FR-135 FR-138 a passed time must be answered; "Yes" says its alerts start at once', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await page.goto('/schedule/new');
  await page.locator('label', { hasText: 'Medicine' }).click();
  await page.getByLabel('Name').fill('Early pills');
  await page.getByLabel('Time 1', { exact: true }).fill('08:15');
  const ask = page.getByRole('group', { name: "Also count today's 8:15 AM dose?" });
  for (const r of await ask.getByRole('radio').all()) await expect(r).not.toBeChecked();
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(ask).toContainText("Choose whether to count today's 8:15 AM dose.");
  await expect(page).toHaveURL(/\/schedule\/new$/);
  expect((await get(page, '/api/schedule')).items).toHaveLength(1);
  const alertsNow = page.getByText(/Alerts for it start as soon as you save/);
  await expect(alertsNow).toHaveCount(0);
  await ask.getByText('No, start tomorrow').click();
  await expect(alertsNow).toHaveCount(0);
  await ask.getByText('Yes, count it today').click();
  await expect(alertsNow).toBeVisible();
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  const doses = (await get(page, '/api/today')).doses as { name: string; hhmm: string }[];
  expect(doses.map((d) => `${d.name} ${d.hhmm}`)).toContain('Early pills 08:15');
  await ctx.close();
});

test('CK-133 FR-133 an edit page says it is loading, and says when the item is not there', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  const item = (await get(page, '/api/schedule')).items[0];
  const later = gate();
  await page.route('**/api/schedule', async (r) => {
    await later.passed;
    await r.continue();
  });
  await page.goto(`/schedule/${item.id}`);
  await expect(page.getByRole('heading', { name: 'Edit item' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toBeVisible();
  await expect(page.getByText('Add an item')).toHaveCount(0);
  later.open();
  await expect(page.getByRole('heading', { name: `Edit ${item.name}` })).toBeVisible();
  await page.goto('/schedule/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('alert')).toHaveText('That item has been stopped.');
  await expect(page.getByText('Add an item')).toHaveCount(0);
  await ctx.close();
});

// ---- Friday: Today --------------------------------------------------------------------------

test('CK-223 FR-223 FR-210 Dad’s date, time and place in the header; the viewer’s time beside each dose', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, { timezoneId: 'Asia/Karachi' });
  await setNow(page, at(FRI, '09:15'));
  const later = gate();
  await page.route('**/api/me', async (r) => {
    await later.passed;
    await r.continue();
  });
  await page.goto('/');
  await expect(page.getByText('Loading…')).toBeVisible();
  later.open();
  await expect(header(page)).toContainText(/Friday, October 30 · 9:1[56] AM in New York/);
  // Karachi is nine hours ahead of New York in October.
  await expect(row(page, '10:00 AM')).toContainText('you 7:00 PM');
  await expect(row(page, '8:00 PM')).toContainText('you 5:00 AMnext day');
  await ctx.close();
  const home = await phone(browser);
  await home.page.goto('/');
  await expect(row(home.page, '10:00 AM')).toBeVisible();
  await expect(home.page.getByText(/^you \d/)).toHaveCount(0);
  await home.ctx.close();
});

test('CK-264b FR-264 FR-282 NFR-203 the overdue Given is on the first screen, under a lean header', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await page.goto('/');
  const given = page.getByRole('button', { name: 'Given: Early pills 8:15 AM' });
  const box = (await given.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  expect((await header(page).boundingBox())!.height).toBeLessThanOrEqual(80);
  // Overdue: the doses come first. Nothing logged: no reading section.
  const quick = page.getByRole('region', { name: 'Log a reading' });
  expect((await quick.boundingBox())!.y).toBeGreaterThan(box.y);
  await expect(page.getByRole('heading', { name: /today$/i })).toHaveCount(0);
  await axe(page, 'today, overdue');
  await page.emulateMedia({ colorScheme: 'dark' });
  await axe(page, 'today, overdue, dark');
  await ctx.close();
});

test('CK-278 FR-278 FR-279 FR-294 each row waits for its own answer; a failure is said in view', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  for (const name of ['Pill A', 'Pill B'])
    await add(page, { kind: 'medicine', name, times: ['09:20'] });
  await setNow(page, at(FRI, '09:21'));
  const held = { 'Pill A': gate(), 'Pill B': gate() };
  const ids = Object.fromEntries(
    ((await get(page, '/api/today')).doses as { name: string; itemId: string }[]).map((d) => [
      d.itemId,
      d.name,
    ]),
  );
  await page.route('**/api/doses', async (r) => {
    const name = ids[r.request().postDataJSON().itemId] as keyof typeof held;
    await held[name].passed;
    // Pill A gets a Wi-Fi sign-in page in place of an answer.
    if (name === 'Pill A')
      return r.fulfill({ status: 200, contentType: 'text/html', body: '<html>Sign in</html>' });
    await r.continue();
  });
  await page.goto('/');
  const [a, b] = [row(page, 'Pill A'), row(page, 'Pill B')];
  await a.getByRole('button', { name: /^Given/ }).click();
  await expect(a.getByText('Saving…')).toBeVisible();
  await b.getByRole('button', { name: /^Given/ }).click();
  await expect(b.getByText('Saving…')).toBeVisible();
  // The second tap did not open the first row's buttons again.
  await expect(a.getByText('Saving…')).toBeVisible();
  await expect(a.getByRole('button', { name: /^Given|^Skip/ })).toHaveCount(0);
  held['Pill B'].open();
  await expect(b.getByRole('button', { name: /^Undo/ })).toBeVisible();
  await expect(a.getByText('Saving…')).toBeVisible();

  // The answer lands while the person is at the foot of the page.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(header(page)).not.toBeInViewport();
  held['Pill A'].open();
  const alert = page.getByRole('alert').first();
  await expect(alert).toBeInViewport();
  await expect(alert).not.toContainText('<html>');
  await expect(a.getByRole('button', { name: /^Undo/ })).toHaveCount(0);
  await expect(a.getByRole('button', { name: /^Given/ })).toBeEnabled();
  await ctx.close();
});

test('CK-408 CK-415 FR-408 FR-415 NFR-201 a ringing dose offers Given, Skip, and Snooze and End alarm when someone is alerted; Given is one tap', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await setNow(page, at(FRI, '09:58'));
  await page.goto('/');
  const ten = row(page, '10:00 AM');
  const evening = row(page, '8:00 PM');
  const names = async (r: typeof ten) =>
    (await r.getByRole('button').allTextContents()).map((s) => s.trim());
  await expect(ten.getByText('Later')).toBeVisible();
  expect(await names(ten)).toEqual(['Given', 'Skip']);
  await setNow(page, at(FRI, '10:00'));
  await page.reload();
  await expect(ten.getByText('Due now')).toBeVisible();
  // FR-415: no phone here has alerts on and there is no group, so there is no alarm to act on.
  await expect.poll(() => names(ten)).toEqual(['Given', 'Skip']);
  await onePhoneAlerted(page);
  await page.reload();
  await expect.poll(() => names(ten)).toEqual(['Given', 'Skip', 'Snooze 10 min', 'End alarm']);
  expect(await names(evening)).toEqual(['Given', 'Skip']);
  // End alarm quiets this phone only; the dose stays open.
  await ten.getByRole('button', { name: /^End alarm/ }).click();
  await expect(ten.getByText('Alarm off on this phone')).toBeVisible();
  expect(await names(ten)).toEqual(['Given', 'Skip', 'Snooze 10 min']);

  // NFR-201: opening the app, then one tap.
  await page.goto('/');
  await ten.getByRole('button', { name: /^Given/ }).click();
  await expect(ten.getByRole('button', { name: /^Undo/ })).toBeVisible();
  const saved = (await get(page, '/api/today')).doses.find(
    (d: { at: string }) => d.at === iso(at(FRI, '10:00')),
  );
  expect(saved.record.status).toBe('given');
  await ctx.close();
});

test('CK-283b FR-283 every row has its kind’s 8px edge and is its own card', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await add(page, { kind: 'bp', name: 'BP check', times: ['11:00'] });
  await post(page, '/api/measurements', { kind: 'urine', volumeMl: 350 });
  const look = () =>
    page.locator('main [data-edge]').evaluateAll((els) =>
      els.map((e) => {
        const s = getComputedStyle(e);
        return {
          kind: (e as HTMLElement).dataset.edge!,
          width: s.borderLeftWidth,
          colour: s.borderLeftColor,
        };
      }),
    );
  for (const [path, kinds] of [
    ['/', ['bp', 'insulin', 'medicine', 'urine']],
    ['/schedule', ['bp', 'insulin', 'medicine']],
  ] as const) {
    await page.goto(path);
    await expect(row(page, 'BP check').first()).toBeVisible();
    const rows = await look();
    expect([...new Set(rows.map((r) => r.kind))].sort()).toEqual(kinds);
    expect(new Set(rows.map((r) => r.width))).toEqual(new Set(['8px']));
    // One colour for each kind, and no two kinds share one.
    const colours = new Set(rows.map((r) => `${r.kind} ${r.colour}`));
    expect(colours.size).toBe(kinds.length);
    expect(new Set(rows.map((r) => r.colour)).size).toBe(kinds.length);
    const gap = await page
      .locator('main ul > li:has([data-edge]), main ul > li[data-edge]')
      .evaluateAll((els) =>
        els
          .slice(1)
          .flatMap((e) =>
            e.previousElementSibling
              ? [
                  e.getBoundingClientRect().top -
                    e.previousElementSibling.getBoundingClientRect().bottom,
                ]
              : [],
          ),
      );
    expect(gap.length).toBeGreaterThan(0);
    for (const g of gap) expect(g).toBeCloseTo(12, 0);
  }
  await ctx.close();
});

test('CK-301b NFR-301 FR-310 FR-311 NFR-202 urine in two taps, seen on the other phone; Remove asks first', async ({
  browser,
}) => {
  const [one, two] = [await phone(browser), await phone(browser)];
  await two.page.goto('/');
  await expect(two.page.getByText('350 mL').first()).toBeVisible();
  await one.page.goto('/');
  await one.page.getByRole('button', { name: 'Urine' }).click();
  await one.page.getByRole('dialog').getByRole('button', { name: '400 mL' }).click();
  await expect(two.page.getByRole('button', { name: /^Remove 400 mL/ })).toBeVisible({
    timeout: 3_000,
  });
  const remove = one.page.getByRole('button', { name: /^Remove 400 mL at/ });
  await remove.click();
  const sheet = one.page.getByRole('dialog');
  await expect(
    sheet.getByRole('heading', { name: /^Remove 400 mL at \d+:\d\d AM\?$/ }),
  ).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  expect((await get(one.page, '/api/today')).urineTotalMl).toBe(750);
  await remove.click();
  await sheet.getByRole('button', { name: 'Remove 400 mL' }).click();
  await expect(two.page.getByRole('button', { name: /^Remove 400 mL/ })).toHaveCount(0, {
    timeout: 3_000,
  });
  expect((await get(one.page, '/api/today')).urineTotalMl).toBe(350);
  await one.ctx.close();
  await two.ctx.close();
});

test('CK-1310b FR-1310 NFR-1302 "give another now" is the moment it is tapped; the title fits the case', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await setNow(page, at(FRI, '10:20'));
  await add(page, {
    kind: 'medicine',
    name: 'Paracetamol',
    times: [],
    asNeeded: { gapHours: 4, maxPerDay: 2 },
  });
  await add(page, {
    kind: 'medicine',
    name: 'Antacid',
    times: [],
    asNeeded: { gapHours: null, maxPerDay: 1 },
  });
  await page.goto('/');
  const sheet = page.getByRole('dialog');
  const open = (name: string) => page.getByRole('button', { name: `Given: ${name}` }).click();
  for (const name of ['Paracetamol', 'Antacid']) {
    await open(name);
    if (name === 'Paracetamol') await axe(page, 'as-needed sheet');
    await sheet.getByRole('button', { name: 'Given now' }).click();
    await expect(page.getByText(new RegExp(`^${name} given at 10:2`))).toBeVisible();
  }
  await setNow(page, at(FRI, '11:30'));
  await page.reload();
  await open('Antacid');
  await expect(sheet.getByRole('heading')).toHaveText("Antacid: today's limit is reached");
  await expect(sheet).toContainText('It has been given once today; the limit is 1 a day.');
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  await open('Paracetamol');
  await expect(sheet.getByRole('heading')).toHaveText('Check before giving Paracetamol again');
  await axe(page, 'as-needed check');
  // The sheet stays open for seven minutes while they ask the family.
  await setNow(page, at(FRI, '11:37'));
  await sheet.getByRole('button', { name: 'Yes, give another now' }).click();
  await expect(sheet).toHaveCount(0);
  const log = (await get(page, '/api/today')).logs.find(
    (l: { name: string }) => l.name === 'Paracetamol',
  );
  const last = Date.parse(log.entries.at(-1).takenAt) - at(FRI, '11:37');
  expect(last).toBeGreaterThanOrEqual(0);
  expect(last).toBeLessThan(MIN);
  await open('Paracetamol');
  await expect(sheet.getByRole('heading')).toHaveText("Paracetamol: today's limit is reached");
  await expect(sheet).toContainText('given 2 times today');
  await ctx.close();
});

test('CK-205 NFR-205 the first download is Today; the other tabs follow quietly', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  const html = await (await page.request.get('/')).text();
  const first = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]!);
  expect(first.length).toBeGreaterThan(0);
  const TABS = ['History', 'Schedule', 'Family', 'Day'];
  for (const f of first) expect(f).not.toMatch(/\/(History|Schedule|Family|Day|Join|Trends)-/);
  const body = (
    await Promise.all(first.map(async (f) => (await page.request.get(f)).text()))
  ).join();
  expect(body).toContain('Log a reading');
  // Words only those screens have.
  for (const words of ['Go to a day', 'Schedule changes', 'Sign out on this phone?'])
    expect(body).not.toContain(words);
  await page.goto('/');
  await expect
    .poll(() =>
      page.evaluate(
        (tabs) =>
          tabs.filter((t) =>
            performance.getEntriesByType('resource').some((e) => e.name.includes(`/assets/${t}-`)),
          ),
        TABS,
      ),
    )
    .toEqual(TABS);
  await expect(page).toHaveURL(/\/$/);
  await ctx.close();
});

// ---- Joining and alerts ---------------------------------------------------------------------

test('CK-25 FR-025 FR-027 FR-614 NFR-001 joining: PIN as dots, checked on Continue, each answer shown; three screens', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ timezoneId: ZONE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const tries: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/invite/pin')) tries.push(r.url());
  });
  const started = Date.now();
  const screens: string[] = [];
  const screen = async (heading: string | RegExp) => {
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    screens.push(String(heading));
  };
  await page.goto(inviteUrl());
  await screen('Dad');
  const pin = page.getByLabel('Enter the family PIN');
  const boxes = page.locator('form [aria-hidden="true"]').first();
  await pin.pressSequentially('111111');
  await expect(boxes).toHaveText('••••••');
  await page.getByRole('button', { name: 'Show PIN' }).click();
  await expect(boxes).toHaveText('111111');
  await page.getByRole('button', { name: 'Hide PIN' }).click();
  await expect(boxes).toHaveText('••••••');
  await page.waitForTimeout(300);
  expect(tries).toHaveLength(0); // six digits alone send nothing
  const go = page.getByRole('button', { name: 'Continue' });
  await go.click();
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText("That PIN isn't right. 4 tries left.");
  // Typing clears it; an unfinished PIN has its own words; a new try shows the new answer.
  await pin.pressSequentially('22');
  await expect(alert).toHaveCount(0);
  await go.click();
  await expect(alert).toHaveText('The PIN is 6 digits.');
  await pin.pressSequentially('2222');
  await go.click();
  await expect(alert).toHaveText("That PIN isn't right. 3 tries left.");
  await pin.fill(PIN);
  await go.click();
  await screen('Who are you?');
  await page.getByLabel('Your name').fill('Ayesha');
  await page.getByRole('button', { name: 'Join as a new member' }).click();
  // FR-614: alerts are offered once, before Today; Not now goes on.
  await screen('Get alerts on this phone?');
  await expect(page.getByRole('button', { name: 'Turn on alerts' })).toBeVisible();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByRole('button', { name: 'Urine' })).toBeVisible();
  screens.push('Today');
  expect(screens.length).toBeLessThanOrEqual(4);
  expect(Date.now() - started).toBeLessThan(30_000);
  await ctx.close();
});

test('CK-64 FR-064 a bad link is explained the same way signed in or out, and never as expired', async ({
  browser,
}) => {
  const said: string[] = [];
  for (const state of [undefined, OWNER_STATE]) {
    const ctx = await browser.newContext({ storageState: state, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await page.goto(`/join/${'x'.repeat(32)}`);
    const words = page.getByText(/ask .*(latest|new)/i).first();
    await expect(words).toBeVisible();
    said.push((await words.textContent())!);
    await expect(page.getByText(/expire/i)).toHaveCount(0);
    await ctx.close();
  }
  expect(said[1]).toBe(said[0]);
});

test('CK-604 FR-604 the Alerts screen says what to do when this phone cannot get alerts', async ({
  browser,
}) => {
  const cases: [string, () => void, BrowserContextOptions, RegExp][] = [
    [
      'no push',
      () => {
        delete (window as { PushManager?: unknown }).PushManager;
      },
      {},
      /This browser cannot show alerts/,
    ],
    [
      'iPhone in Safari',
      () => {
        delete (window as { PushManager?: unknown }).PushManager;
      },
      { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1' },
      /Tap Add to Home Screen/,
    ],
    [
      'blocked',
      () => Object.defineProperty(Notification, 'permission', { get: () => 'denied' }),
      {},
      /Alerts are blocked for this app in the phone's settings/,
    ],
  ];
  for (const [name, script, options, words] of cases) {
    const { ctx, page } = await phone(browser, options);
    await page.addInitScript(script);
    await page.goto('/alerts');
    const part = page.locator('section').filter({ hasText: 'This phone' }).first();
    await expect(part, name).toContainText(words);
    await expect(part.getByRole('button'), name).toHaveCount(0);
    await ctx.close();
  }
  // Keys not set up.
  const { ctx, page } = await phone(browser);
  const s = await get(page, '/api/alerts/settings');
  await page.route('**/api/alerts/settings', (r) =>
    r.fulfill({ json: { ...s, push: { ...s.push, publicKey: null } } }),
  );
  await page.goto('/alerts');
  await expect(page.getByText(/Phone alerts are not set up for this app yet/)).toBeVisible();
  await ctx.close();
});

test('CK-608 FR-608 signing out drops this phone’s alerts first, then the session', async ({
  browser,
}) => {
  // A phone of its own: its session ends here.
  const ctx = await browser.newContext({ timezoneId: ZONE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(inviteUrl());
  await page.getByLabel('Enter the family PIN').fill(PIN);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Bilal');
  await page.getByRole('button', { name: 'Join as a new member' }).click();
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.addInitScript(() => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/sign-out';
    const sub = {
      endpoint,
      toJSON: () => ({ endpoint, keys: {} }),
      unsubscribe: () => {
        console.log('phone unsubscribed');
        return Promise.resolve(true);
      },
    };
    const reg = { pushManager: { getSubscription: () => Promise.resolve(sub) } };
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
      value: () => Promise.resolve(reg),
    });
  });
  await page.route('**/api/alerts/push/subscribe', (r) => r.fulfill({ json: { ok: true } }));
  const steps: string[] = [];
  page.on('console', (m) => m.text() === 'phone unsubscribed' && steps.push('phone'));
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (/unsubscribe|logout/.test(path)) steps.push(`${path} ${r.postDataJSON()?.endpoint}`);
  });
  await page.goto('/family');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect.poll(() => steps.length).toBe(3);
  const endpoint = 'https://fcm.googleapis.com/fcm/send/sign-out';
  expect(steps).toEqual([
    `/api/alerts/push/unsubscribe ${endpoint}`,
    'phone',
    `/api/logout ${endpoint}`,
  ]);
  await expect.poll(async () => (await page.request.get('/api/me')).status()).toBe(401);
  await ctx.close();
});

test('CK-510 FR-510 disconnecting the group asks first, names it, and starts on Cancel', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  const s = await get(page, '/api/alerts/settings');
  const telegram = { ...s.telegram, botReady: true, chatTitle: 'Dad care', lastError: null };
  await page.route('**/api/alerts/settings', (r) => r.fulfill({ json: { ...s, telegram } }));
  let asked = 0;
  await page.route('**/api/alerts/telegram', async (r) => {
    asked++;
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto('/alerts');
  await page.getByRole('button', { name: 'Disconnect group' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Disconnect Dad care?' })).toBeVisible();
  await expect(sheet).toContainText('no more alerts and no evening summary');
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(sheet).toHaveCount(0);
  expect(asked).toBe(0);
  await page.getByRole('button', { name: 'Disconnect group' }).click();
  await sheet.getByRole('button', { name: 'Disconnect Dad care' }).click();
  await expect(page.getByText('Telegram group disconnected.')).toBeVisible();
  expect(asked).toBe(1);
  await ctx.close();
});

test('CK-607 FR-607 the app can be installed: manifest, standalone, icons of the size they say', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const m = await get(page, href!);
  expect(m).toMatchObject({ name: 'seniorApp', display: 'standalone', start_url: '/' });
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  );
  for (const i of m.icons as { src: string; sizes: string }[]) {
    const size = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return `${img.naturalWidth}x${img.naturalHeight}`;
    }, i.src);
    expect(size).toBe(i.sizes);
  }
  await ctx.close();
});

// ---- Midnight, and the 25-hour day ------------------------------------------------------------

test('CK-214 FR-214 an open Today asks again each minute, and moves to Saturday at midnight by itself', async ({
  browser,
}) => {
  // IMP-361: it waits on real minutes, and the minute after midnight can be a full minute away
  // when the first one came late on a busy computer.
  test.setTimeout(240_000);
  const { ctx, page } = await phone(browser);
  await setNow(page, at(FRI, '23:58') + 30_000);
  await page.goto('/');
  await expect(header(page)).toContainText('Friday, October 30');
  await expect(row(page, 'Early pills').first()).toBeVisible();
  let asked = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/today')) asked++;
  });
  // Nobody touches either phone: the only news is the time.
  await expect.poll(() => asked, { timeout: 90_000 }).toBeGreaterThan(0);
  await expect(header(page)).toContainText('Saturday, October 31', { timeout: 130_000 });
  // Saturday's doses, none of them marked yet.
  const today = page.getByRole('list', { name: "Today's doses" });
  await expect(today.getByRole('button', { name: 'Given: Insulin 10:00 AM' })).toBeVisible();
  await expect(today.getByRole('button', { name: /^Undo/ })).toHaveCount(0);
  await ctx.close();
});

test('CK-284c FR-284 FR-285 last night’s dose given at 12:30 AM is saved as after midnight, on Friday’s chart', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await setNow(page, at(FRI, '22:00'));
  await add(page, { kind: 'medicine', name: 'Night pills', times: ['23:00'] });
  await setNow(page, at(SAT, '00:31'));
  await page.goto('/');
  const late = page.getByRole('list', { name: 'Doses from yesterday' });
  await late.getByRole('button', { name: 'Given: Night pills 11:00 PM' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Pick the time it was given' }).click();
  await sheet.getByLabel('Given at').fill('00:30');
  await expect(sheet).toContainText('This is after midnight, the day after the dose.');
  await sheet.getByRole('button', { name: 'Save time' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(late.getByRole('listitem').filter({ hasText: 'Night pills' })).toContainText(
    '12:30 AM · 1 hour 30 minutes late',
  );
  const friday = (await get(page, `/api/history/${FRI}`)).doses.find(
    (d: { name: string }) => d.name === 'Night pills',
  );
  expect(friday.record.givenAt).toBe(iso(at(SAT, '00:30')));
  await ctx.close();
});

test('CK-294 FR-113 FR-202 the 25-hour day: one 1:30 AM dose, still Sunday after 24 hours, Monday after 25', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await setNow(page, at(SAT, '12:00'));
  await add(page, { kind: 'medicine', name: 'Small hours pill', times: ['01:30'] });
  const midnight = at(SUN, '00:00');
  // 1:31 AM, the first time round.
  await setNow(page, midnight + 91 * MIN);
  await page.goto('/');
  await expect(header(page)).toContainText(/Sunday, November 1 · 1:3[12] AM/);
  const pill = row(page, 'Small hours pill');
  await expect(pill).toHaveCount(1);
  await expect(pill).toContainText('Due now');
  // 1:31 AM again, an hour later: the same dose, an hour overdue, not a new one.
  await setNow(page, midnight + 151 * MIN);
  await page.reload();
  await expect(header(page)).toContainText(/Sunday, November 1 · 1:3[12] AM/);
  await expect(pill).toHaveCount(1);
  await expect(pill).toContainText('Overdue');
  await pill.getByRole('button', { name: /^Given/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading')).toContainText('was due 1 hour');
  await sheet.getByRole('button', { name: 'Given just now' }).click();
  await expect(pill).toContainText(/1:3[12] AM · 1 hour( 1 minute)? late/);
  // 24 hours 30 minutes in it is 11:30 PM, still Sunday.
  await setNow(page, midnight + (24 * 60 + 30) * MIN);
  await page.reload();
  await expect(header(page)).toContainText(/Sunday, November 1 · 11:3[01] PM/);
  await expect(pill).toContainText('Given');
  await setNow(page, midnight + 25 * 60 * MIN);
  await page.reload();
  await expect(header(page)).toContainText(/Monday, November 2 · 12:0[01] AM/);
  await ctx.close();
});

// ---- Monday: History, Trends, the report ------------------------------------------------------

test('CK-710 FR-710 FR-709 FR-733 FR-734 a past day: the day either side, a fix seen on the other phone, Undo asks', async ({
  browser,
}) => {
  const [one, two] = [await phone(browser), await phone(browser)];
  await setNow(one.page, at(MON, '09:00'));
  await two.page.goto('/history');
  const sunday = two.page.getByRole('link', { name: /Sun, Nov 1/ });
  const before = await sunday.textContent();
  const p = one.page;
  await p.goto(`/history/${SUN}`);
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Sunday, November 1');
  await p.getByRole('button', { name: 'Previous day' }).click();
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Saturday, October 31');
  await p.getByRole('button', { name: 'Next day' }).click();
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Sunday, November 1');

  const morning = p
    .getByRole('list', { name: 'Doses this day' })
    .getByRole('listitem')
    .filter({ hasText: /10:00 AM.*Insulin/ });
  await morning.getByRole('button', { name: /^Skip/ }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Not needed today' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Skip this dose' }).click();
  await expect(morning).toContainText('Skipped');
  await expect.poll(() => sunday.textContent(), { timeout: 3_000 }).not.toBe(before);
  await expect(sunday).toContainText('1 skipped');

  await morning.getByRole('button', { name: /^Undo/ }).click();
  const sheet = p.getByRole('dialog');
  await expect(sheet).toContainText('You marked Insulin 10:00 AM skipped at 9:0');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(morning).toContainText('Skipped');

  await p.getByRole('button', { name: 'Today' }).click();
  await expect(p).toHaveURL(/:\d+\/$/);
  await two.page
    .getByRole('link', { name: /^Today/ })
    .filter({ hasText: /reading|dose/i })
    .click();
  await expect(two.page).toHaveURL(/:\d+\/$/);

  // A day before the chart: there is nothing to try again.
  await p.goto('/history/2026-10-01');
  await expect(p.getByRole('alert')).toBeVisible();
  await expect(p.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await p.getByRole('button', { name: 'Back to History' }).last().click();
  await expect(p).toHaveURL(/\/history$/);
  await one.ctx.close();
  await two.ctx.close();
});

test('CK-805 FR-805 FR-806 a tapped mark is read out; the table holds the same values', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await post(page, '/api/measurements', { kind: 'bp', systolic: 191, diastolic: 112, pulse: 71 });
  await post(page, '/api/measurements', { kind: 'urine', volumeMl: 90 });
  await page.goto('/trends');
  const section = (name: string) => page.getByRole('region', { name, exact: true });
  const bp = section('Blood pressure');
  await bp.getByTestId('chart-slot').last().click();
  const words = bp.locator('[aria-live="polite"]');
  await expect(words).toHaveText(/^Mon, Nov 2, 9:\d\d AM: 191\/112, pulse 71$/);
  await bp.getByText('Show as table').click();
  const cells = bp.getByRole('row').last().getByRole('cell');
  await expect(cells).toHaveText([/^Mon, Nov 2, 9:\d\d AM$/, '191/112', '71']);

  const urine = section('Urine per day');
  await urine.getByTestId('chart-slot').first().click(); // Friday
  await expect(urine.locator('[aria-live="polite"]')).toHaveText('Fri, Oct 30: 350 mL');
  // FR-846: one day at a time from there, by button or by key.
  await urine.getByRole('button', { name: 'Next' }).click();
  await expect(urine.getByTestId('chart-readout')).toHaveText('Sat, Oct 31: nothing recorded');
  const slider = urine.getByRole('slider');
  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', 'Mon, Nov 2: 90 mL');
  await expect(urine.getByRole('button', { name: 'Next' })).toBeDisabled();
  await slider.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuetext', 'Sun, Nov 1: nothing recorded');
  await slider.press('Home');
  await expect(urine.getByTestId('chart-readout')).toHaveText('Fri, Oct 30: 350 mL');
  await urine.getByText('Show as table').click();
  await expect(urine.getByRole('row')).toHaveText([
    'DayTotal',
    'Fri, Oct 30350 mL',
    'Sat, Oct 31–',
    'Sun, Nov 1–',
    'Mon, Nov 290 mL',
  ]);
  await ctx.close();
});

test('CK-309 FR-309 FR-808 FR-909 no screen calls a reading high, low, normal or abnormal', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  for (const [path, reading] of [
    ['/', '191/112'],
    [`/history`, '1 BP reading'],
    ['/trends', '191/112'],
    ['/report', '191/112'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(reading).first()).toBeAttached();
    const words = await page.locator('main').innerText();
    expect(words.match(/\b(high|low|normal|abnormal)\b/gi), path).toBeNull();
  }
  await ctx.close();
});

test('CK-907 FR-907 FR-911 NFR-903 the report fits a phone, and prints dark on white with no buttons', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser, { colorScheme: 'dark' });
  await setNow(page, at(MON, '09:10'));
  const long = 'Hydrochlorothiazide-and-Amiloride 5/50';
  const item = await add(page, { kind: 'medicine', name: long, times: ['09:12'] });
  await post(page, '/api/doses', {
    itemId: item.id,
    at: iso(at(MON, '09:12')),
    status: 'skipped',
    reason: 'Averyveryverylongreasonwithoutanyspaceinitatallsoithastobreaksomewhere',
  });
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => void (window as unknown as { printed: number }).printed++;
  });
  await page.goto('/report');
  await expect(page.getByText(long).first()).toBeVisible();
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await wide()).toBeLessThanOrEqual(390);
  const cut = await page
    .locator('article *')
    .evaluateAll(
      (els) => els.filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).length,
    );
  expect(cut).toBe(0);
  await page.getByRole('button', { name: 'Print or save as PDF' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

  const colours = () =>
    page.evaluate(() => {
      const paper = document.querySelector('[data-screen]')!;
      const words = document.querySelector('article h2')!;
      return [getComputedStyle(paper).backgroundColor, getComputedStyle(words).color];
    });
  expect((await colours())[0]).not.toBe('rgb(255, 255, 255)');
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  expect(await colours()).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
  await expect(page.locator('main button:visible, nav:visible')).toHaveCount(0);
  const breaks = await page
    .locator('article tr, article li')
    .evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).breakInside))]);
  expect(breaks).toEqual(['avoid']);
  await ctx.close();
});

test('CK-1009 FR-1009 FR-1012 Export says what the file holds and that it is private', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  await page.goto('/export');
  await expect(page.getByText('doses.csv', { exact: true })).toBeVisible();
  // FR-1012: the button comes before the list of files, and the words are plain.
  const button = (await page.getByRole('button', { name: 'Download all data' }).boundingBox())!;
  const list = (await page.getByRole('list', { name: 'Files' }).boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(list.y);
  const words = await page.getByRole('main').innerText();
  expect(words).not.toMatch(/\bUTC\b|\bPython\b|\bR\b/);
  const names = await page
    .getByRole('list', { name: 'Files' })
    .locator('li > :first-child')
    .allTextContents();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download all data' }).click();
  const zip = readFileSync(await (await file).path());
  // The files named on the screen are the files inside.
  // Each file in a ZIP starts with its own header: a mark, 26 bytes, then the name.
  const inside = [
    ...zip
      .toString('latin1')
      .matchAll(/PK\x03\x04[\s\S]{26}[\w-]+\/([A-Za-z_]+\.(?:csv|json|txt))/g),
  ].map((m) => m[1]!);
  expect(inside.sort()).toEqual([...names].sort());
  await expect(page.getByText(/holds health information. Keep it somewhere private/)).toBeVisible();
  await ctx.close();
});

for (const [ids, path, open] of [
  ['NFR-103', '/schedule', null],
  ['NFR-103 NFR-1302 NFR-1102', '/schedule/new', 'Other'],
  ['NFR-302', '/', 'Blood pressure'],
  ['NFR-302', '/', 'Urine'],
  ['NFR-702', '/history', null],
  ['NFR-702', `/history/${SUN}`, null],
  ['NFR-702', '/history/activity', null],
  ['NFR-802', '/trends', null],
  ['NFR-902', '/report', null],
  ['NFR-1003', '/export', null],
] as const)
  test(`CK-13b ${ids} axe finds nothing serious on ${path}${open ? ` (${open})` : ''}`, async ({
    browser,
  }) => {
    const { ctx, page } = await phone(browser);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    if (path === '/schedule/new') await page.locator('label', { hasText: open! }).first().click();
    else if (open) {
      await page
        .getByRole('region', { name: 'Log a reading' })
        .getByRole('button', { name: open })
        .click();
      const sheet = page.getByRole('dialog');
      await expect(sheet).toBeVisible();
      // NFR-302: number fields bring up the number pad.
      for (const f of await sheet.locator('input:not([type="date"], [type="time"])').all()) {
        const label = await f.evaluate((e) => (e as HTMLInputElement).labels?.[0]?.textContent);
        if (!label?.startsWith('Note')) await expect(f).toHaveAttribute('inputmode', 'numeric');
      }
    }
    if (path === '/trends') await page.getByText('Show as table').first().click();
    await axe(page, path);
    await ctx.close();
  });

test('CK-259b FR-259 FR-217 a dose never marked last night is on Today while its alerts go out, then only on its own day', async ({
  browser,
}) => {
  const { ctx, page } = await phone(browser);
  const TUE = '2026-11-03';
  await setNow(page, at(MON, '22:00'));
  await add(page, { kind: 'medicine', name: 'Forgotten pills', times: ['23:30'] });
  await setNow(page, at(TUE, '00:30'));
  await page.goto('/');
  await expect(page.getByRole('list', { name: 'Doses from yesterday' })).toContainText(
    'Forgotten pills',
  );
  await setNow(page, at(TUE, '08:00'));
  await page.goto('/');
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  // Tonight's is on the list; last night's is not, and nothing on the page speaks of yesterday.
  await expect(row(page, 'Forgotten pills')).toHaveCount(1);
  await expect(page.getByText(/yesterday/i)).toHaveCount(0);
  await page.goto(`/history/${MON}`);
  const night = page
    .getByRole('list', { name: 'Doses this day' })
    .getByRole('listitem')
    .filter({ hasText: 'Forgotten pills' });
  await expect(night).toContainText('11:30 PM');
  await expect(night).toContainText('Not marked');
  await night.getByRole('button', { name: /^Given/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await ctx.close();
});

// Last: it signs out every other phone of this chart.
test('CK-017 FR-017 a new PIN says what it does, signs out the other phones at once, and they get back in with it', async ({
  browser,
}) => {
  const NEW_PIN = '135790';
  const { ctx, page } = await phone(browser);
  const guestCtx = await browser.newContext({ timezoneId: ZONE, serviceWorkers: 'block' });
  const guest = await guestCtx.newPage();
  const enter = async (pin: string) => {
    await guest.goto(inviteUrl());
    await guest.getByLabel('Enter the family PIN').fill(pin);
    await guest.getByRole('button', { name: 'Continue' }).click();
  };
  await enter(PIN);
  await guest.getByLabel('Your name').fill('Nadia');
  await guest.getByRole('button', { name: 'Join as a new member' }).click();
  await expect.poll(async () => (await guest.request.get('/api/me')).status()).toBe(200);
  await guest.goto('/');
  await expect(guest.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();

  await page.goto('/invite');
  await page.getByRole('button', { name: 'Change the PIN' }).click();
  await expect(page.getByText(/signs out everyone else and your other phones/)).toBeVisible();
  await axe(page, 'new PIN');
  await page.getByLabel('New 6-digit PIN').fill(NEW_PIN);
  await page.getByRole('button', { name: 'Save new PIN' }).click();
  await expect(
    page.getByText(`PIN changed to ${NEW_PIN}. Everyone else is signed out`),
  ).toBeVisible();

  // Nadia touches nothing: her open screen is signed out live.
  await expect(
    guest.getByRole('heading', { name: 'Ask the family for the invite link' }),
  ).toBeVisible({ timeout: 10_000 });
  // The phone it was set on goes on working.
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();

  await enter(PIN);
  await expect(guest.getByText(/That PIN isn't right/)).toBeVisible();
  await enter(NEW_PIN);
  await guest.getByRole('button', { name: /Nadia/ }).click();
  await expect.poll(async () => (await guest.request.get('/api/me')).status()).toBe(200);
  await guestCtx.close();
  await ctx.close();
});
