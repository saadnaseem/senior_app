// 2026-12-13 (D-030, D-031): as-needed medicines on the form and Today, Give all for a time slot.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';

async function axe(page: Page, what: string) {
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
    bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`),
    what,
  ).toEqual([]);
}

test('CK-1301 FR-1301 FR-1303 FR-1305 as-needed medicine: add, give, asked before a second', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule/new');
  await page.getByText('Medicine', { exact: true }).click();
  await page.getByLabel('Name').fill('Paracetamol');
  await page.getByText('As needed, like a painkiller').click();
  await expect(page.getByText('Pick a time')).toHaveCount(0);
  await page.getByLabel('At least … hours apart (optional)').fill('4');
  await page.getByLabel('At most … a day (optional)').fill('4');
  await page.getByLabel('Dose (optional)').fill('500 mg');
  await axe(page, 'form');
  await page
    .getByRole('button', { name: /^(Add|Save)/ })
    .last()
    .click();
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(page.getByText('As needed', { exact: true })).toBeVisible();
  await expect(page.getByText(/At least 4 hours apart · at most 4 a day/)).toBeVisible();

  await page.goto('/');
  const section = page.getByRole('region', { name: 'As needed' });
  await expect(section.getByText('Not given in the last 24 hours')).toBeVisible();
  await section.getByRole('button', { name: 'Given: Paracetamol' }).click();
  await page.getByRole('button', { name: 'Given now' }).click();
  await expect(page.getByText(/Paracetamol given at/)).toBeVisible();
  await expect(section.getByText(/Last given .* by /)).toBeVisible();
  await expect(section.getByText(/1 today · at most 4 · next from/)).toBeVisible();

  // A second one straight away asks first, with Cancel as the main button.
  await section.getByRole('button', { name: 'Given: Paracetamol' }).click();
  await expect(
    page.getByRole('heading', { name: 'Check before giving Paracetamol again' }),
  ).toBeVisible();
  await expect(page.getByText(/gave it at .*At least 4 hours apart: next from/)).toBeVisible();
  await axe(page, 'check sheet');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(
    page.getByRole('region', { name: 'Paracetamol today' }).getByText('Given'),
  ).toHaveCount(1);
  await ctx.close();
});

test('CK-276 FR-276 Give all shows on a due slot and lists each dose', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const zone = (await (await page.request.get('/api/today')).json()).timeZone as string;
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(Date.now() + 5 * 60_000));
  for (const name of ['GA one', 'GA two'])
    expect(
      (
        await page.request.post('/api/schedule', {
          data: { kind: 'medicine', name, times: [hhmm] },
        })
      ).ok(),
    ).toBe(true);
  await page.reload();
  const btn = page.getByRole('button', { name: /^Give all .* \(2\)$/ });
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(page.getByRole('list', { name: /Doses at/ }).getByRole('listitem')).toHaveCount(2);
  await axe(page, 'give all sheet');
  await page.getByRole('button', { name: 'Yes, all given now' }).click();
  await expect(page.getByText('Marked given: GA one, GA two.')).toBeVisible();
  await ctx.close();
});

async function touchPage(browser: import('@playwright/test').Browser, reducedMotion?: 'reduce') {
  const ctx = await browser.newContext({
    storageState: OWNER_STATE,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    ...(reducedMotion ? { reducedMotion } : {}),
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y = 420) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x, y, id: 1 }],
    });
  /** Start, move in steps (with an optional pause before letting go), and end. */
  const swipe = async (x0: number, x1: number, y = 420, dy = 0, holdMs = 0) => {
    await touch('touchStart', x0, y);
    for (let i = 1; i <= 6; i++)
      await touch('touchMove', x0 + ((x1 - x0) * i) / 6, y + (dy * i) / 6);
    if (holdMs) await page.waitForTimeout(holdMs);
    await touch('touchEnd');
    await page.waitForTimeout(500); // the slide out and in
  };
  const shift = () =>
    page.evaluate(() => {
      const m = document.querySelector<HTMLElement>('[data-screen] > main')!;
      return new DOMMatrix(getComputedStyle(m).transform).m41;
    });
  return { ctx, page, touch, swipe, shift };
}

test('CK-277 FR-277 swipe follows the finger, slides to the next tab, or slides back', async ({
  browser,
}) => {
  const { ctx, page, touch, swipe, shift } = await touchPage(browser);
  await page.goto('/');
  await expect(page.locator('nav a[aria-current="page"]')).toHaveText('Today');

  // Mid-swipe the page follows the finger; the tab bar stays put. Wait for the doses, so the
  // bar is measured where it rests and not while Today is still loading.
  await expect(
    page
      .getByRole('list', { name: "Today's doses" })
      .or(page.getByText('Nothing on the schedule yet')),
  ).toBeVisible();
  await expect(page.locator('nav[aria-label="Main"]')).toBeVisible();
  const bar = await page.locator('nav[aria-label="Main"]').boundingBox();
  expect(bar).not.toBeNull();
  await touch('touchStart', 300);
  for (const x of [290, 260, 220, 200]) await touch('touchMove', x);
  expect(await shift()).toBeCloseTo(-100, 0);
  expect(await page.locator('nav[aria-label="Main"]').boundingBox()).toEqual(bar);
  await touch('touchEnd');
  await expect(page).toHaveURL(/\/history$/);
  await page.waitForTimeout(400);
  expect(await shift()).toBe(0); // the new page has slid fully in

  await swipe(300, 120);
  await expect(page).toHaveURL(/\/schedule$/);
  await swipe(300, 120);
  await expect(page).toHaveURL(/\/family$/);
  // Past the last tab: it moves a little (resistance), then slides back.
  await touch('touchStart', 300);
  for (const x of [290, 250, 200]) await touch('touchMove', x);
  expect(await shift()).toBeCloseTo(-25, 0);
  await touch('touchEnd');
  await page.waitForTimeout(400);
  expect(await shift()).toBe(0);
  await expect(page).toHaveURL(/\/family$/);
  await swipe(100, 300);
  await expect(page).toHaveURL(/\/schedule$/);

  // A short, slow drag slides back.
  await swipe(200, 150, 420, 0, 900);
  await expect(page).toHaveURL(/\/schedule$/);
  expect(await shift()).toBe(0);
  // Mostly up or down is a scroll; one from the screen's edge is the phone's Back.
  await swipe(300, 200, 600, -300);
  await swipe(10, 250);
  await expect(page).toHaveURL(/\/schedule$/);
  expect(await shift()).toBe(0);

  // Not while a sheet is open, and the tabs still work by tapping.
  await page.goto('/');
  await page.getByRole('button', { name: 'Urine' }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await swipe(300, 120, 200);
  await expect(page).toHaveURL(/\/$/);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Family' }).tap();
  await expect(page).toHaveURL(/\/family$/);
  // The window never scrolls sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await ctx.close();
});

test('CK-277b FR-277 with reduced motion the tab changes without sliding', async ({ browser }) => {
  const { ctx, page, touch } = await touchPage(browser, 'reduce');
  await page.goto('/');
  await expect(page.locator('nav a[aria-current="page"]')).toHaveText('Today');
  // Flaked when the swipe began while Today was still loading.
  await page.waitForLoadState('networkidle');
  await touch('touchStart', 300);
  for (const x of [290, 250, 200, 150]) await touch('touchMove', x);
  const moved = await page.evaluate(
    () => document.querySelector<HTMLElement>('[data-screen] > main')!.style.transform,
  );
  expect(moved).toBe('');
  await touch('touchEnd');
  await expect(page).toHaveURL(/\/history$/);
  await ctx.close();
});

test('CK-275 FR-275 a dose marked 20 minutes late offers "It was on time"', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const zone = (await (await page.request.get('/api/today')).json()).timeZone as string;
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(Date.now() - 20 * 60_000));
  if (
    hhmm >
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date())
  )
    test.skip(true, 'too close to midnight');
  const item = await (
    await page.request.post('/api/schedule', {
      data: { kind: 'medicine', name: 'Late pill', times: [hhmm], countToday: true },
    })
  ).json();
  await page.reload();
  await page.getByRole('button', { name: /^Given: Late pill/ }).click();
  const fix = page.getByRole('button', { name: /^It was on time: / });
  await expect(fix).toBeVisible();
  await expect(page.getByText(/Late pill marked given at/)).toBeVisible();
  await fix.click();
  await expect(fix).toHaveCount(0);
  const dose = (await (await page.request.get('/api/today')).json()).doses.find(
    (d: { itemId: string }) => d.itemId === item.id,
  );
  expect(dose.record.givenAt).toBe(dose.at);
  await ctx.close();
});

test('CK-1301b FR-1301 the as-needed form refuses a gap over 24 hours', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule/new');
  await page.getByText('Medicine', { exact: true }).click();
  await page.getByLabel('Name').fill('Laxative');
  await page.getByText('As needed, like a painkiller').click();
  await page.getByLabel('At least … hours apart (optional)').fill('30');
  await page
    .getByRole('button', { name: /^(Add|Save)/ })
    .last()
    .click();
  await expect(page.getByText('Enter whole hours, 1 to 24, or leave it empty.')).toBeVisible();
  await expect(page).toHaveURL(/\/schedule\/new$/);
  await ctx.close();
});
