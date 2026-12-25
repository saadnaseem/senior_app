// December 2026 app and charts batch (IMP-250 to IMP-278): a broken screen, an updated app, alerts
// the server refused, out-of-order answers, close marks and dates on charts, old addresses.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
test.use({ storageState: OWNER_STATE });

const boxes = (page: Page, id: string, nth = 0) =>
  page
    .locator('svg[role=img]')
    .nth(nth)
    .getByTestId(id)
    .evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { left: r.left, right: r.right };
      }),
    );

test('CK-293 FR-293 a screen that breaks says so and the tabs still work', async ({ page }) => {
  await page.route('**/api/history', (r) => r.fulfill({ json: { days: [null] } }));
  await page.goto('/history');
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
  await page.getByRole('link', { name: 'Family' }).click();
  await expect(page.getByRole('heading', { name: 'Family' })).toBeVisible();
});

test('CK-215 NFR-215 another build reloads an open app once, not over typed text', async ({
  page,
}) => {
  const front = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const mark = () => page.evaluate(() => ((window as { kept?: boolean }).kept = true));
  const kept = () => page.evaluate(() => (window as { kept?: boolean }).kept === true);
  await page.goto('/history/activity');
  await expect(page.getByLabel('Search')).toBeVisible();
  await mark();
  // The same build: nothing happens.
  await front();
  await page.waitForTimeout(300);
  expect(await kept()).toBe(true);

  await page.route('**/build.json', (r) => r.fulfill({ json: { id: 'another', assets: [] } }));
  await page.getByLabel('Search').fill('insulin');
  await front();
  await page.waitForTimeout(300);
  expect(await kept()).toBe(true);

  await page.getByLabel('Search').fill('');
  await front();
  await expect.poll(() => kept().catch(() => true)).toBe(false);
  await expect(page.getByLabel('Search')).toBeVisible();
  // Still another build after the reload: no loop.
  await mark();
  await front();
  await page.waitForTimeout(500);
  expect(await kept()).toBe(true);
});

test('CK-613 FR-613 Today says alerts are off when the server refuses this phone', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    const sub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test',
      toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: {} }),
    };
    PushManager.prototype.getSubscription = () =>
      Promise.resolve(sub as unknown as PushSubscription);
  });
  let status = 200;
  await page.route('**/api/alerts/push/subscribe', (r) =>
    r.fulfill({ status, json: status === 200 ? { ok: true } : { error: {} } }),
  );
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const sent = page.waitForResponse('**/api/alerts/push/subscribe');
  await page.reload();
  await sent;
  await expect(page.getByText('Alerts are off on this phone.')).toHaveCount(0);
  status = 500;
  await page.reload();
  await expect(page.getByText('Alerts are off on this phone.')).toBeVisible();
});

test('CK-735 FR-735 the old addresses open Trends and the report', async ({ page }) => {
  await page.goto('/history/trends');
  await expect(page.getByRole('heading', { name: 'Trends' })).toBeVisible();
  await expect(page).toHaveURL(/\/trends$/);
  await page.goto('/history/report');
  await expect(page.getByRole('heading', { name: /^Care report/ })).toBeVisible();
  await expect(page).toHaveURL(/\/report$/);
});

test('CK-292 FR-292 a slow answer for another range never replaces the picked one', async ({
  page,
}) => {
  await page.route('**/api/trends?days=90', async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    await new Promise((done) => setTimeout(done, 800));
    await r.fulfill({ json: { ...body, bp: [] } });
  });
  await page.request.post('/api/measurements', {
    data: { kind: 'bp', systolic: 128, diastolic: 79 },
  });
  await page.goto('/trends');
  await expect(page.getByRole('img', { name: /^Blood pressure readings/ })).toBeVisible();
  const late = page.waitForResponse('**/api/trends?days=90');
  await page.getByRole('button', { name: '90 days' }).click();
  await expect(page.getByRole('img', { name: /^Blood pressure readings/ })).toHaveCount(0);
  await page.getByRole('button', { name: '7 days' }).click();
  await expect(page.getByRole('img', { name: /^Blood pressure readings/ })).toBeVisible();
  await late;
  await page.waitForTimeout(200);
  await expect(page.getByText('No readings in this range.')).toHaveCount(0);
});

for (const size of ['normal', 'largest']) {
  test(`CK-844 FR-844 FR-845 close readings and dates stay apart (${size} text)`, async ({
    page,
  }) => {
    await page.addInitScript((s) => localStorage.setItem('care.textSize', s), size);
    await page.route('**/api/trends?days=*', async (r) => {
      const days = Number(new URL(r.request().url()).searchParams.get('days'));
      const iso = (d: number, min = 0) =>
        new Date(Date.UTC(2026, 10, 1 + d, 12, min)).toISOString();
      const bp = [0, 5, 10].map((min) => ({
        takenAt: iso(days - 1, min),
        systolic: 130 + min,
        diastolic: 80,
        pulse: null,
      }));
      const all = Array.from({ length: days }, (_, i) => ({
        date: iso(i).slice(0, 10),
        total: 0,
        given: 0,
        skipped: 0,
        notMarked: 0,
        urineTotalMl: 1200 + i,
        bpCount: 0,
      }));
      await r.fulfill({
        json: { from: all[0]!.date, to: all.at(-1)!.date, days: all, bp, custom: [] },
      });
    });
    await page.goto('/trends');
    // 7 days a second time comes from the kept copy: the mark tapped before must not stay picked.
    for (const [range, last] of [
      ['7 days', 'Nov 7'],
      ['30 days', 'Nov 30'],
      ['90 days', 'Jan 29'],
      ['7 days', 'Nov 7'],
    ] as const) {
      await page.getByRole('button', { name: range }).click();
      await expect(page.locator(`svg[role=img][aria-label$="${last}"]`)).toHaveCount(2);
      await expect(page.getByText('Tap the chart to read a value.')).toHaveCount(2);
      const plot = (await page.locator('svg[role=img]').first().boundingBox())!;
      // 009 FR-849: the chart is drawn one unit to a pixel.
      const scale = 1;
      await expect(page.locator('svg[role=img]').first()).toHaveAttribute(
        'viewBox',
        new RegExp(`^0 0 ${Math.round(plot.width)} `),
      );
      for (const chart of [0, 1]) {
        const dates = await boxes(page, 'chart-date', chart);
        expect(dates.length, `${range} dates`).toBeGreaterThan(size === 'normal' ? 2 : 1);
        for (let i = 0; i < dates.length; i++) {
          expect(dates[i]!.left).toBeGreaterThanOrEqual(plot.x);
          expect(dates[i]!.right).toBeLessThanOrEqual(plot.x + plot.width + 0.5);
          if (i) expect(dates[i]!.left - dates[i - 1]!.right).toBeGreaterThan(1);
        }
      }
      const marks = await page
        .locator('svg[role=img]')
        .first()
        .locator('circle')
        .evaluateAll((els) => [...new Set(els.map((e) => Number(e.getAttribute('cx'))))]);
      expect(marks).toHaveLength(3);
      expect(marks[1]! - marks[0]!).toBeGreaterThanOrEqual(7.99);
      expect(marks[2]!).toBeLessThanOrEqual(plot.width - 16 + 0.01);
      // A tap on the middle mark reads the middle reading.
      await page.touchscreen.tap(plot.x + marks[1]! * scale, plot.y + 60 * scale);
      await expect(page.getByText(/^\w{3}, \w{3} \d{1,2}, .*: 135\/80$/)).toBeVisible();
    }
    // At the bottom the tab bar covers nothing (see claim.spec.ts).
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id} ${v.nodes.map((n) => n.html).join()}`)).toEqual([]);
    await page.screenshot({ path: `test-results/trends-${size}.png`, fullPage: true });

    // 009 FR-849 (IMP-195): on a 320px phone the axis text is still the body size (it was about
    // 15px), and nothing leaves the chart.
    await page.setViewportSize({ width: 320, height: 700 });
    const chart = page.locator('svg[role=img]').first();
    // 320 less the page's side padding, which grows with the text size.
    const wide = size === 'normal' ? 280 : 270;
    await expect(chart).toHaveAttribute('viewBox', new RegExp(`^0 0 ${wide} `));
    const drawn = await chart.evaluate((el: SVGSVGElement) => {
      const svg = el.getBoundingClientRect();
      const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const texts = [...el.querySelectorAll('text')];
      return {
        body: 1.125 * root,
        sizes: texts.map((t) => parseFloat(getComputedStyle(t).fontSize)),
        inside: texts.every((t) => {
          const b = t.getBoundingClientRect();
          return b.left >= svg.left - 0.5 && b.right <= svg.right + 0.5;
        }),
        scale: svg.width / el.viewBox.baseVal.width,
      };
    });
    expect(drawn.scale).toBeCloseTo(1, 2);
    expect(drawn.sizes.length).toBeGreaterThan(3);
    for (const px of drawn.sizes) expect(px).toBeCloseTo(drawn.body, 1);
    expect(drawn.inside).toBe(true);
  });
}

test('CK-736 FR-736 stopped items have their own group in Which item', async ({ page }) => {
  const made = await page.request.post('/api/schedule', {
    data: { kind: 'custom', name: 'Old weight', unit: 'kg', times: [] },
  });
  const item = (await made.json()) as { id: string; version: number };
  const entry = await page.request.post('/api/measurements', {
    data: { kind: 'custom', itemId: item.id, value: 70 },
  });
  expect(entry.status()).toBe(201);
  const stop = await page.request.delete(`/api/schedule/${item.id}`, {
    data: { version: item.version },
  });
  expect(stop.status()).toBe(200);
  const answer = page.waitForResponse('**/api/history/activity*');
  await page.goto('/history/activity');
  const items = (await (await answer).json()).choices.items as { name: string; stopped: boolean }[];
  const stopped = items.filter((i) => i.stopped).map((i) => i.name);
  expect(stopped).toContain('Old weight');
  const pick = page.getByLabel('Which item');
  await expect(pick.locator('optgroup[label="Stopped items"] option')).toHaveText(stopped);
  await expect(pick.locator(':scope > option')).toHaveCount(1 + items.length - stopped.length);
});

test('CK-712 Schedule changes ends by saying where doses and readings are', async ({ page }) => {
  await page.goto('/schedule/changes');
  await expect(page.getByText('Doses and readings are in All activity.')).toBeVisible();
});

test('CK-1010 FR-1010 the export asks for the chart by year', async ({ page }) => {
  await page.goto('/export');
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/export')) asked.push(new URL(r.url()).search);
  });
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download all data' }).click();
  expect((await file).suggestedFilename()).toMatch(/^seniorApp-export-.*\.zip$/);
  expect(asked.length).toBeGreaterThan(0);
  for (const q of asked) expect(q).toMatch(/^\?year=\d{4}$/);
});

test('CK-347 FR-347 a save that got no answer, tried again, is one entry; CK-308 both errors', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Blood pressure', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Systolic (top)').fill('400');
  await sheet.getByLabel('Diastolic (bottom)').fill('300');
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  // FR-308 (IMP-274): both fields say what is wrong at once, and the first has the focus.
  await expect(sheet.getByText('Top number: 50 to 260.')).toBeVisible();
  await expect(sheet.getByText('Bottom number: 30 to 160.')).toBeVisible();
  await expect(sheet.getByLabel('Systolic (top)')).toBeFocused();

  const ids: string[] = [];
  await page.route('**/api/measurements', async (r) => {
    ids.push((r.request().postDataJSON() as { requestId: string }).requestId);
    // The first try reaches the server; its answer never reaches the phone.
    if (ids.length > 1) return r.continue();
    await r.fetch();
    await r.abort();
  });
  await sheet.getByLabel('Systolic (top)').fill('117');
  await sheet.getByLabel('Diastolic (bottom)').fill('73');
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet.getByText(/No connection/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Saved 117/73. It is in the readings further down.')).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(ids[0]).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  expect(ids[1]).toBe(ids[0]);
  await expect(
    page
      .getByRole('list', { name: 'Blood pressure readings' })
      .getByText('117/73', { exact: true }),
  ).toHaveCount(1);

  // Another sheet is another entry.
  await page.getByRole('button', { name: 'Blood pressure', exact: true }).click();
  await sheet.getByLabel('Systolic (top)').fill('117');
  await sheet.getByLabel('Diastolic (bottom)').fill('73');
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet).toHaveCount(0);
  expect(ids[2]).not.toBe(ids[0]);
});

test("CK-906 FR-906 the report keeps today's part-day urine out of the average", async ({
  page,
}) => {
  await page.route('**/api/report?*', async (r) => {
    const body = await (await r.fetch()).json();
    const day = (n: number) =>
      new Date(Date.parse(`${body.to}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
    body.urine = [
      { date: day(2), totalMl: 1200, entries: 4 },
      { date: day(1), totalMl: 1400, entries: 5 },
      { date: day(0), totalMl: 200, entries: 1 },
    ];
    await r.fulfill({ json: body });
  });
  await page.goto('/report');
  const urine = page.getByRole('region', { name: 'Urine per day' });
  await expect(urine).toContainText(
    'Average 1,300 mL a day, over the 2 days with entries before today · 200 mL so far today',
  );
  await expect(urine.getByRole('row').last()).toContainText('200 mL so far');
});

for (const size of ['normal', 'largest']) {
  test(`CK-218 NFR-218 what takes the focus stops above the tab bar (${size} text)`, async ({
    page,
  }) => {
    await page.addInitScript((s) => localStorage.setItem('care.textSize', s), size);
    await page.goto('/family');
    await expect(page.getByRole('heading', { name: 'Family' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const hidden = await page.evaluate(() => {
      const bar = document.querySelector('nav[aria-label=Main]')!;
      const out: string[] = [];
      let below = 0;
      for (const b of document.querySelectorAll<HTMLElement>('main button, main a')) {
        window.scrollTo(0, 0);
        if (b.getBoundingClientRect().bottom > window.innerHeight) below++;
        b.scrollIntoView({ block: 'nearest' });
        if (b.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 0.5)
          out.push(b.innerText);
      }
      return { out, below };
    });
    expect(hidden.below).toBeGreaterThan(0);
    expect(hidden.out).toEqual([]);
  });
}

test('CK-847 FR-847 the range stays on reload and Back, and adds no step', async ({ page }) => {
  const on = (name: string) => page.getByRole('button', { name, pressed: true });
  await page.goto('/history');
  await page.getByRole('button', { name: 'See trends' }).click();
  await expect(on('30 days')).toBeVisible();
  await page.getByRole('button', { name: '7 days' }).click();
  await page.getByRole('button', { name: '90 days' }).click();
  await expect(page).toHaveURL(/\/trends\?days=90$/);
  await page.reload();
  await expect(on('90 days')).toBeVisible();
  await page.getByRole('link', { name: 'Schedule' }).click();
  await expect(page.getByRole('heading', { name: 'Schedule', exact: true })).toBeVisible();
  await page.goBack();
  await expect(on('90 days')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/history$/);
  await page.goto('/trends?days=12');
  await expect(on('30 days')).toBeVisible();
});

test('CK-937 FR-937 the report has its heading before its data', async ({ page }) => {
  await page.route('**/api/report*', () => {}); // never answers
  await page.goto('/report');
  await expect(page.getByRole('heading', { level: 1, name: 'Doctor report' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

for (const size of ['normal', 'largest'])
  test(`CK-740 FR-740 the date in Go to a day shows whole (${size} text)`, async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('care.textSize', s), size);
    await page.goto('/history');
    const field = page.getByLabel('Go to a day');
    // The room its own words and picker need, measured on a copy as wide as it likes.
    const [has, needs] = await field.evaluate((el) => {
      const copy = el.cloneNode() as HTMLInputElement;
      copy.style.cssText = 'position:absolute;width:max-content;min-width:0;flex:none';
      el.parentElement!.appendChild(copy);
      const need = copy.getBoundingClientRect().width;
      copy.remove();
      return [el.getBoundingClientRect().width, need];
    });
    expect(has).toBeGreaterThanOrEqual(needs!);
    // The first day's name is on the first screen, above the tab bar.
    const first = page.getByRole('list', { name: 'Care days' }).getByText('Today', { exact: true });
    const [name, bar] = [await first.boundingBox(), await page.locator('.tab-bar').boundingBox()];
    expect(name!.y + name!.height).toBeLessThanOrEqual(bar!.y);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide).toBeLessThanOrEqual(390);
  });
