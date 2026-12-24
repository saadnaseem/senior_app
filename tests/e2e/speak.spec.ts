import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const OWNER_STATE = '.wrangler/e2e/owner.json';
const SHOTS = process.env.SPEAK_SHOTS;

async function check(page: Page, screen: string) {
  // Scanned at the bottom, so nothing sits under the fixed tab bar (a scan artifact, IMP-085).
  const y = await page.evaluate(() => {
    const was = window.scrollY;
    window.scrollTo(0, document.body.scrollHeight);
    return was;
  });
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await page.evaluate((to) => window.scrollTo(0, to), y);
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${screen}: ${v.id} @ ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual(
    [],
  );
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide, `${screen} scrolls sideways`).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${screen}.png` });
}

const draft = {
  volumeMl: null,
  systolic: null,
  diastolic: null,
  pulse: null,
  value: null,
  ask: [],
};

test('CK-171 Speak: off until an admin turns it on; record, check, fill in, save once', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const sent: { audio?: string; type?: string; text?: string }[] = [];
  await page.route('**/api/speech/read', async (route) => {
    sent.push(route.request().postDataJSON());
    const at = new Date().toISOString();
    await route.fulfill({
      json: {
        heard: 'Urine 137 ml, blood pressure is 131, and call the doctor',
        drafts: [
          { ...draft, kind: 'urine', volumeMl: 137, takenAt: at },
          { ...draft, kind: 'bp', systolic: 131, takenAt: at, ask: ['Type the bottom number.'] },
        ],
        notSaved: ['call the doctor'],
      },
    });
  });

  // FR-1701
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Log a reading', exact: true })).toBeVisible();
  const speak = page.getByRole('button', { name: 'Speak', exact: true });
  await expect(speak).toHaveCount(0);
  await page.goto('/family');
  await page.getByRole('button', { name: 'Turn on Speak', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Speak to log: on', exact: true })).toBeVisible();
  await check(page, 'speak-family');

  // FR-1702: says who gets the recording, once per phone.
  await page.goto('/');
  await speak.scrollIntoViewIfNeeded();
  await check(page, 'speak-today');
  await speak.click();
  await expect(page.getByText('Your recording is sent to Google')).toBeVisible();
  await check(page, 'speak-intro');
  await page.getByRole('button', { name: 'Start', exact: true }).click();

  // FR-1711: a tap under a second is not a recording, and nothing is sent.
  await expect(
    page.getByRole('heading', { name: 'Listening… speak now', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByText('That was too short to hear.')).toBeVisible();
  expect(sent).toHaveLength(0);
  await page.getByRole('button', { name: 'Speak again', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Listening… speak now', exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(1600);
  await check(page, 'speak-listening');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  // FR-1730, FR-1724: two cards; the missing number stops Save.
  await expect(page.getByRole('heading', { name: 'Is this right?', exact: true })).toBeVisible();
  expect(sent[0]!.type).toMatch(/^audio\/(mp4|webm)/);
  expect(sent[0]!.audio!.length).toBeGreaterThan(1000);
  await expect(page.getByText('137 mL', { exact: true })).toBeVisible();
  await expect(page.getByText('“call the doctor”')).toBeVisible();
  await check(page, 'speak-check');
  await expect(page.getByRole('button', { name: /^Save/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Fill in what is missing', exact: true }).click();
  await page.getByLabel('Diastolic (bottom)').fill('140');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(
    page.getByText('The top number should be higher than the bottom one.'),
  ).toBeVisible();
  await page.getByLabel('Diastolic (bottom)').fill('83');
  await check(page, 'speak-edit');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('131/83', { exact: true })).toBeVisible();

  // FR-1733, FR-1735: saved, marked as spoken.
  await page.getByRole('button', { name: 'Save 2 readings', exact: true }).click();
  await expect(page.getByText('Saved 2 readings.')).toBeVisible();
  const row = page.getByRole('listitem').filter({ hasText: '137 mL' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(', by voice');
  await check(page, 'speak-saved');

  // FR-1716, FR-1731: typed words, and closing saves nothing.
  await speak.click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await speak.click();
  await expect(
    page.getByRole('heading', { name: 'Listening… speak now', exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.getByRole('button', { name: 'Type it instead', exact: true }).click();
  await page.getByLabel('What did you measure?').fill('urine 137 ml');
  await page.getByRole('button', { name: 'Next: check it', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Is this right?', exact: true })).toBeVisible();
  expect(sent.at(-1)).toEqual({ text: 'urine 137 ml' });
  await page.getByRole('button', { name: 'Cancel, save nothing', exact: true }).click();
  await expect(row).toHaveCount(1);
  await ctx.close();
});

test('CK-172 Speak at Largest text and in the dark fits a phone; a refused microphone says so', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.route('**/api/speech/read', (route) =>
    route.fulfill({ json: { heard: 'Hello', drafts: [], notSaved: [] } }),
  );
  await page.goto('/family');
  await page.locator('label', { hasText: 'Largest' }).click();
  await page.goto('/');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('did not let the app use the microphone')).toBeVisible();
  await check(page, 'speak-refused-dark-largest');
  await page.getByLabel('What did you measure?').fill('Hello');
  await page.getByRole('button', { name: 'Next: check it', exact: true }).click();
  await expect(page.getByText('I did not find a reading in that.')).toBeVisible();
  await check(page, 'speak-none-dark-largest');
  await ctx.close();
});

test('CK-1736 FR-1736 a number for a day in another unit: the card opens with that unit and waits', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const at = new Date().toISOString();
  await page.route('**/api/speech/read', (route) =>
    route.fulfill({
      json: {
        heard: 'Weight 72',
        drafts: [
          {
            ...draft,
            kind: 'custom',
            itemId: 'w',
            name: 'Weight',
            unit: 'kg',
            value: 72,
            takenAt: at,
          },
        ],
        notSaved: [],
      },
    }),
  );
  const saves: { entries: { value: number; unit: string }[] }[] = [];
  await page.route('**/api/speech/save', async (route) => {
    saves.push(route.request().postDataJSON());
    if (saves.length > 1) return route.fulfill({ status: 201, json: { saved: 1 } });
    await route.fulfill({
      status: 409,
      json: {
        error: { code: 'unit_changed', message: 'Check.', index: 0, unit: 'lb', range: [50, 500] },
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Listening… speak now', exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.getByRole('button', { name: 'Save 1 reading', exact: true }).click();
  await expect(
    page.getByText(/^Weight was in lb on .+ Check the number, then save\.$/),
  ).toBeVisible();
  await expect(page.getByLabel('Weight (lb)')).toHaveValue('72');
  await check(page, 'speak-unit-changed');
  // Going back without a change still shows the warning on the card.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('72 lb', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Weight was in lb on /)).toBeVisible();
  await page.getByRole('button', { name: 'Edit Weight 72 lb', exact: true }).click();
  await page.getByLabel('Weight (lb)').fill('159');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Save 1 reading', exact: true }).click();
  await expect(page.getByText('Saved 1 reading.')).toBeVisible();
  expect(saves.map((s) => [s.entries[0]!.value, s.entries[0]!.unit])).toEqual([
    [72, 'kg'],
    [159, 'lb'],
  ]);
  await ctx.close();
});

test('CK-1711 FR-1711 a Cancel pressed while the microphone starts cancels, and does not stop', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  // The microphone starts when the test says so.
  await page.addInitScript(() => {
    localStorage.setItem('cc-speak-told', 'Google');
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      await new Promise((go) => window.addEventListener('mic-on', go, { once: true }));
      return real(c);
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Wait…', exact: true })).toBeVisible();
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  const box = (await cancel.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.evaluate(() => window.dispatchEvent(new Event('mic-on')));
  await expect(
    page.getByRole('heading', { name: 'Listening… speak now', exact: true }),
  ).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await ctx.close();
});
