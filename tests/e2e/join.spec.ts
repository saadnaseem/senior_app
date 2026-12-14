import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
let inviteUrl = '';

const ORIGIN = `http://localhost:${process.env.E2E_PORT ?? 8788}`;
const SETUP_CODE = 'e2e-setup-code'; // scripts/e2e.vars
const PIN = '482915';
const NEW_PIN = '135790';

/** CK-13: no serious or critical accessibility violations on this screen. */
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

/** CK-15: every request stays on our own origin. */
function watchOrigins(context: BrowserContext) {
  const foreign: string[] = [];
  context.on('request', (req) => {
    const u = new URL(req.url());
    if (u.protocol.startsWith('http') && u.origin !== ORIGIN) foreign.push(req.url());
  });
  return foreign;
}

test('CK-12 setup → invite → join on a second phone → removal signs them out', async ({
  browser,
}) => {
  const ownerCtx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const guestCtx = await browser.newContext();
  const foreignOwner = watchOrigins(ownerCtx);
  const foreignGuest = watchOrigins(guestCtx);
  const owner = await ownerCtx.newPage();
  const guest = await guestCtx.newPage();

  // FR-001: setup screen while no circle exists.
  const first = await owner.goto('/');
  expect(first?.headers()['x-robots-tag']).toContain('noindex');
  await expect(owner.getByRole('heading', { name: 'Set up the care circle' })).toBeVisible();
  await axe(owner, 'setup');

  await owner.getByLabel('Setup code').fill(SETUP_CODE);
  await owner.getByLabel('Who is being cared for?').fill('Dad');
  await owner.getByLabel('Their time zone').selectOption(ZONE);
  await owner.getByLabel('Your name').fill('Omar');
  await owner.getByLabel('Choose a 6-digit family PIN').fill(PIN);
  await owner.getByRole('button', { name: 'Create circle' }).click();

  // FR-022: invite screen with copy.
  await expect(owner.getByRole('heading', { name: 'Invite someone' })).toBeVisible();
  await expect(owner.getByText('The circle is ready. Now invite the family.')).toBeVisible();
  const link = owner.getByLabel('Invite link');
  await expect(link).toHaveValue(/\/join\/[A-Za-z0-9_-]{32}$/);
  inviteUrl = await link.inputValue();
  await owner.getByRole('button', { name: 'Copy link' }).click();
  await expect(owner.getByText('Link copied.')).toBeVisible();
  expect(await owner.evaluate(() => navigator.clipboard.readText())).toBe(inviteUrl);
  await axe(owner, 'invite');

  // FR-041 (IMP-039): no API request carries the invite token in its address or its Referer.
  const token = inviteUrl.split('/join/')[1]!;
  const apiUrls: string[] = [];
  guest.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/'))
      apiUrls.push(`${r.url()} ${r.headers()['referer'] ?? ''}`);
  });

  // NFR-001: link → signed in. Screens: PIN, name, Today (3 ≤ 4).
  const started = Date.now();
  await guest.goto(inviteUrl);
  await expect(guest.getByRole('heading', { name: 'Dad' })).toBeVisible();
  // FR-005: no member names before the PIN.
  await expect(guest.getByText('Omar')).toHaveCount(0);
  await axe(guest, 'join-pin');

  // FR-027 (IMP-050): Continue with nothing typed, then a wrong PIN: the tries-left message shows.
  await guest.getByRole('button', { name: 'Continue' }).click();
  await expect(guest.getByText('The PIN is 6 digits.')).toBeVisible();
  await guest.getByLabel('Enter the family PIN').fill('000000');

  await guest.getByRole('button', { name: 'Continue' }).click(); // FR-025
  await expect(guest.getByText("That PIN isn't right. 4 tries left.")).toBeVisible();
  await expect(guest.getByText('The PIN is 6 digits.')).toHaveCount(0);
  await guest.getByLabel('Enter the family PIN').fill(PIN);
  await guest.getByRole('button', { name: 'Continue' }).click(); // FR-025

  // FR-006: names after the PIN.
  await expect(guest.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Omar' })).toBeVisible();
  await axe(guest, 'join-name');

  // FR-009: duplicate name is caught and offers that member.
  await guest.getByLabel('Your name').fill(' omar ');
  await guest.getByRole('button', { name: 'Join as a new member' }).click();
  await expect(guest.getByText('Someone is already called that. Is that you?')).toBeVisible();
  await expect(guest.getByRole('button', { name: "Yes, I'm Omar" })).toBeVisible();

  await guest.getByLabel('Your name').fill('Sara');
  await guest.getByRole('button', { name: 'Join as a new member' }).click();
  // CK-614 FR-614: alerts are offered before Today; Not now goes on.
  await expect(guest.getByRole('heading', { name: 'Get alerts on this phone?' })).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Turn on alerts' })).toBeVisible();
  await axe(guest, 'welcome');
  await guest.getByRole('button', { name: 'Not now' }).click();
  await expect(guest.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();
  const joinSeconds = (Date.now() - started) / 1000;
  expect(joinSeconds).toBeLessThan(30);
  expect(apiUrls.join('\n')).toContain('/api/invite/pin');
  expect(apiUrls.filter((u) => u.includes(token))).toEqual([]);
  // Scanned at the bottom, so no button sits under the fixed tab bar (a scan artifact, IMP-085;
  // which button lands there depends on the hour and the zone's name).
  await guest.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await axe(guest, 'today');

  // FR-013: the owner sees Sara in the list.
  await owner.getByRole('link', { name: 'Family' }).click();
  await expect(owner.getByRole('heading', { name: 'Family' })).toBeVisible();
  await expect(owner.getByText('2 people can see and log')).toBeVisible();
  await expect(owner.getByText('Sara', { exact: true })).toBeVisible();
  await axe(owner, 'family');

  // FR-016 + MV-6: removal with "also change the PIN".
  await owner.getByRole('button', { name: 'Manage Sara' }).click();
  await axe(owner, 'manage-sheet');
  await owner.getByRole('button', { name: 'Remove from the circle' }).click();
  await expect(owner.getByRole('heading', { name: 'Remove Sara?' })).toBeVisible();
  await expect(owner.getByLabel('Also change the PIN')).toBeChecked();
  await owner.getByLabel('New 6-digit PIN').fill(NEW_PIN);
  await axe(owner, 'remove-sheet');
  await owner.getByRole('button', { name: 'Remove Sara' }).click();
  await expect(owner.getByText(`Sara was removed. The new PIN is ${NEW_PIN}.`)).toBeVisible();
  await expect(owner.getByText('1 person can see and log')).toBeVisible();

  // FR-016 / FR-012: Sara's phone loses access on its next action.
  await guest.getByRole('link', { name: 'Family' }).click();
  await expect(
    guest.getByRole('heading', { name: 'Ask the family for the invite link' }),
  ).toBeVisible();
  await axe(guest, 'no-access');

  // FR-017: the old PIN no longer works on a new phone.
  const third = await (await browser.newContext()).newPage();
  await third.goto(inviteUrl);
  await third.getByLabel('Enter the family PIN').fill(PIN);
  await third.getByRole('button', { name: 'Continue' }).click(); // FR-025
  await expect(third.getByText("That PIN isn't right.")).toBeVisible();

  // Hand the signed-in owner and the current link + PIN to schedule.spec.ts.
  await ownerCtx.storageState({ path: '.wrangler/e2e/owner.json' });
  writeFileSync('.wrangler/e2e/circle.json', JSON.stringify({ inviteUrl, pin: NEW_PIN }));

  test.info().annotations.push({ type: 'join-seconds', description: joinSeconds.toFixed(1) });
  expect([...foreignOwner, ...foreignGuest]).toEqual([]);
});

test('FR-023: a made-up invite link reveals nothing', async ({ page }) => {
  await page.goto('/join/abcdefghijklmnopqrstuvwxyz012345');
  await expect(page.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  await expect(page.getByText('Dad')).toHaveCount(0);
  await axe(page, 'link-invalid');
});

test('offline during join: says so, and nothing is saved', async ({ browser }) => {
  expect(inviteUrl).not.toBe('');
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(inviteUrl);
  await expect(page.getByLabel('Enter the family PIN')).toBeVisible();
  await ctx.setOffline(true);
  await page.getByLabel('Enter the family PIN').fill(NEW_PIN);
  await page.getByRole('button', { name: 'Continue' }).click(); // FR-025
  await expect(page.getByText('No connection — try again.')).toBeVisible();
  await ctx.setOffline(false);
  // Back online, the same phone can carry on with the current PIN.
  await page.getByLabel('Enter the family PIN').fill(NEW_PIN);
  await page.getByRole('button', { name: 'Continue' }).click(); // FR-025
  await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Omar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sara' })).toHaveCount(0);
});

test('CK-14 NFR-005: join screen usable within 2 s on a slow 4G phone; JS under 200 kB gzipped', async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  // Lighthouse's mobile profile: 150 ms RTT, 1.6 Mbps down, 750 kbps up, 4x CPU slowdown.
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await page.goto(inviteUrl, { waitUntil: 'commit' });
  await expect(page.getByLabel('Enter the family PIN')).toBeEditable();
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'join-screen-ms', description: String(ms) });
  console.log(`join screen usable after ${ms} ms (throttled)`);
  expect(ms).toBeLessThanOrEqual(2000);

  const js = readdirSync('dist/assets').filter((f) => f.endsWith('.js'));
  const gz = js.reduce((n, f) => n + gzipSync(readFileSync(`dist/assets/${f}`)).length, 0);
  console.log(`client JS ${(gz / 1024).toFixed(1)} kB gzipped`);
  expect(gz).toBeLessThanOrEqual(200 * 1024);
});
