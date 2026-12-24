// Improvements batch 8 (P2 polish): focus to the first error, chips, not found, Help, the
// first-visit card, text size and light/dark on this phone, type radios, duplicate names,
// urine empty state, Trends axis labels, and the wider column on tablets.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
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

/** NFR-004: nothing pushes the page sideways. */
async function noSideways(page: Page) {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
}

test('CK-181 FR-150 radio circles; FR-250 focus to the first error; FR-151 duplicate warning', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule/new');

  // FR-150: every type option has a visible empty circle until chosen, and is ≥ 48px tall.
  const options = page.locator('fieldset', { hasText: 'What is it?' }).locator('label');
  await expect(options).toHaveCount(6); // 012 FR-1113: Blood sugar (mg/dL); 002 FR-136: Exercise
  for (const o of await options.all()) {
    await expect(o.locator('[data-radio="off"]')).toBeVisible();
    expect((await o.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }

  // FR-250: nothing chosen → focus lands on the type choice, the first field with an error.
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page.getByText('Choose what this is.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Insulin' })).toBeFocused();

  await options.filter({ hasText: 'Medicine' }).click();
  await expect(options.filter({ hasText: 'Medicine' }).locator('[data-radio="on"]')).toBeVisible();
  await expect(options.filter({ hasText: 'Insulin' }).locator('[data-radio="off"]')).toBeVisible();
  // Medicine has no default name: the name is now the first error.
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page.getByLabel('Name')).toBeFocused();
  await axe(page, 'item-form-errors');

  // A first item, by API, then the same name typed again warns but still saves.
  const add = await page.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'Batch8 pills', times: ['23:58'] },
  });
  expect(add.ok()).toBe(true);
  await page.goto('/schedule/new');
  await options.filter({ hasText: 'Medicine' }).click();
  await page.getByLabel('Name').fill('  batch8 PILLS ');
  const warning = page.getByText(
    'There is already an item called Batch8 pills. You can still save it.',
  );
  await expect(warning).toBeVisible();
  await page.getByLabel('Time 1').fill('23:57');
  await axe(page, 'item-form-duplicate');
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(page.getByRole('link', { name: /batch8 pills/i })).toHaveCount(2);
  await ctx.close();
});

test('CK-181 FR-331 BP labels; FR-250 focus on Systolic; FR-330 urine empty; FR-251 chips', async ({
  browser,
}) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    const ctx = await browser.newContext({
      serviceWorkers: 'block',
      storageState: OWNER_STATE,
      colorScheme,
    });
    const page = await ctx.newPage();
    // One dose in each state, and no urine yet today.
    await page.route('**/api/today', async (r) => {
      const res = await r.fetch();
      const body = await res.json();
      const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
      const dose = (id: string, name: string, at: string, record: object | null) => ({
        itemId: id,
        kind: 'medicine',
        name,
        doseText: null,
        usualBy: null,
        unit: null,
        range: null,
        hhmm: '00:00',
        at,
        state: 'later',
        record,
      });
      const rec = (status: string) => ({
        id: `r-${status}`,
        status,
        by: 'Omar',
        at: ago(5),
        givenAt: status === 'given' ? ago(5) : null,
        reason: null,
      });
      body.doses = [
        dose('c-given', 'Chip given', ago(10), rec('given')),
        dose('c-skipped', 'Chip skipped', ago(10), rec('skipped')),
        dose('c-due', 'Chip due', ago(5), null),
        dose('c-over', 'Chip overdue', ago(40), null),
        dose('c-later', 'Chip later', new Date(Date.now() + 60 * 60_000).toISOString(), null),
      ];
      body.yesterday = null;
      body.urine = [];
      body.urineTotalMl = 0;
      await r.fulfill({ json: body });
    });
    await page.goto('/');
    const list = page.getByRole('list', { name: "Today's doses" });
    const icons: string[] = [];
    for (const [name, word] of [
      ['Chip given', 'Given'],
      ['Chip skipped', 'Skipped'],
      ['Chip due', 'Due now'],
      ['Chip overdue', 'Overdue'],
      ['Chip later', 'Later'],
    ]) {
      const chip = list
        .getByRole('listitem')
        .filter({ hasText: name })
        .locator('span.rounded-lg', { hasText: word });
      await expect(chip).toBeVisible();
      icons.push(await chip.locator('svg').innerHTML());
    }
    // FR-251: five states, five different icons.
    expect(new Set(icons).size).toBe(5);
    // 003 FR-282: Today leaves an empty reading section out (no "0 mL" either).
    await expect(page.getByRole('region', { name: 'Urine today' })).toHaveCount(0);
    await axe(page, `today-chips-${colorScheme}`);

    if (colorScheme === 'light') {
      await page
        .getByRole('region', { name: 'Log a reading' })
        .getByRole('button', { name: 'Blood pressure', exact: true })
        .click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByLabel('Systolic (top)')).toHaveAccessibleDescription(/mmHg/);
      await expect(sheet.getByLabel('Diastolic (bottom)')).toHaveAccessibleDescription(/mmHg/);
      await sheet.getByLabel('Diastolic (bottom)').fill('80');
      await sheet.getByRole('button', { name: 'Save reading' }).click();
      await expect(sheet.getByText('Top number: 50 to 260.')).toBeVisible();
      await expect(sheet.getByLabel('Systolic (top)')).toBeFocused();
      await axe(page, 'bp-sheet-error');
    }
    await ctx.close();
  }
});

test('CK-181 FR-053 an unknown address says Page not found', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/history/nothing');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page).toHaveURL(/\/history\/nothing$/);
  await axe(page, 'not-found');
  await page.getByRole('button', { name: 'Go to Today' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  await ctx.close();
});

test('CK-181 FR-252 How this works on the first visits; FR-052 Help from Family', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const card = page.getByRole('region', { name: 'How this works' });
  await expect(card).toBeVisible();
  await axe(page, 'today-intro');
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  await expect(page.getByRole('region', { name: 'How this works' })).toHaveCount(0);

  await page.goto('/family');
  await page.getByRole('button', { name: 'Help: how this works' }).click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByRole('heading', { name: 'Help', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to Family' })).toBeVisible();
  await expect(page.getByText('Not marked', { exact: true })).toBeVisible();
  for (const h of [
    'Marking a dose on Today',
    'Log a reading',
    'As-needed medicines',
    'What the labels mean',
    'Alerts',
    'Who sees what',
  ])
    await expect(page.getByRole('heading', { name: h, exact: true })).toBeVisible();
  await axe(page, 'help');
  await page.getByRole('button', { name: 'Go to Today' }).click();
  await expect(page).toHaveURL(/\/$/);
  await ctx.close();
});

test('CK-181 FR-050 Largest text and FR-051 Dark on this phone; 390 px still fits', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.goto('/family');
  await page.locator('label', { hasText: 'Largest' }).click();
  await expect(page.getByRole('radio', { name: 'Largest' })).toBeChecked();
  const rootPx = () =>
    page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(await rootPx()).toBe(20);
  await page.locator('label', { hasText: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const paper = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(await paper()).toBe('rgb(15, 22, 32)');
  await noSideways(page);
  await axe(page, 'family-largest-dark');

  // Kept on this phone across reloads, applied before the screen draws.
  await page.goto('/');
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  expect(await rootPx()).toBe(20);
  expect(await paper()).toBe('rgb(15, 22, 32)');
  await noSideways(page);
  await axe(page, 'today-largest-dark');
  // Every main tab still reads in full on one line.
  for (const tab of await page.getByRole('navigation', { name: 'Main' }).getByRole('link').all()) {
    const lines = await tab.evaluate((el) => {
      // 003 FR-253: the icon sits above the word; only the word must be one line (FR-268: in its span).
      const text = el.querySelector('span')!;
      const r = document.createRange();
      r.selectNodeContents(text);
      return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size;
    });
    expect(lines).toBe(1);
  }

  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Urine', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await noSideways(page);
  await axe(page, 'urine-sheet-largest-dark');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.waitForFunction(() => !history.state?.sheet); // 003 FR-287: the sheet's step is gone

  // Light on a dark phone; then back to Normal and Automatic.
  await page.goto('/family');
  await page.locator('label', { hasText: 'Light' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await paper()).toBe('rgb(238, 243, 249)');
  await axe(page, 'family-largest-light');
  await page.locator('label', { hasText: 'Automatic' }).click();
  expect(await paper()).toBe('rgb(15, 22, 32)');
  await page.locator('label', { hasText: 'Normal' }).click();
  expect(await rootPx()).toBe(16);
  await ctx.close();
});

test('CK-181 FR-840 large values get short axis labels that stay inside the chart', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const add = await page.request.post('/api/schedule', {
    data: { kind: 'custom', name: 'Big counter', unit: 'steps', times: [] },
  });
  expect(add.ok()).toBe(true);
  const item = (await add.json()) as { id: string };
  for (const [value, minsAgo] of [
    [1_000_000, 3],
    [985_500, 2],
  ] as [number, number][]) {
    const r = await page.request.post('/api/measurements', {
      data: {
        kind: 'custom',
        itemId: item.id,
        value,
        note: null,
        takenAt: new Date(Date.now() - minsAgo * 60_000).toISOString(),
      },
    });
    expect(r.ok()).toBe(true);
  }
  for (const size of ['normal', 'largest']) {
    await page.goto('/family');
    await page.locator('label', { hasText: size === 'normal' ? 'Normal' : 'Largest' }).click();
    await page.goto('/trends');
    const section = page.getByRole('region', { name: 'Big counter (steps)' });
    await expect(section).toContainText('1,000,000 steps');
    const svg = section.locator('svg[role="img"]');
    await expect(svg).toBeVisible();
    const fit = await svg.evaluate((el) => {
      const s = el as SVGSVGElement;
      const plotLeft = Number(s.querySelector('line')!.getAttribute('x1'));
      const labels = [...s.querySelectorAll('text[text-anchor="end"]')].filter((t) =>
        t.getAttribute('dy'),
      ) as SVGTextElement[];
      return {
        texts: labels.map((t) => t.textContent ?? ''),
        fits: labels.every((t) => {
          const b = t.getBBox();
          return b.x >= 0 && b.x + b.width <= plotLeft;
        }),
      };
    });
    expect(fit.fits).toBe(true);
    expect(fit.texts.some((t) => /k$|M$/.test(t))).toBe(true);
    expect(new Set(fit.texts).size).toBe(fit.texts.length);
  }
  await axe(page, 'trends-big-largest');
  await page.goto('/family');
  await page.locator('label', { hasText: 'Normal' }).click();
  await ctx.close();
});

test('CK-181 FR-054 phones keep the column; tablets get up to 600 px', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('list', { name: "Today's doses" })).toBeVisible();
  const width = () =>
    page.locator('[data-screen]').evaluate((el) => el.getBoundingClientRect().width);
  expect(await width()).toBe(390);
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect.poll(width).toBe(600);
  await axe(page, 'today-tablet');
  await ctx.close();
});
