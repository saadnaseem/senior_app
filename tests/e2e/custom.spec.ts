import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

const OWNER_STATE = '.wrangler/e2e/owner.json';

async function axe(page: Page, screen: string) {
  // Scanned at the bottom, so nothing sits under the fixed tab bar (a scan artifact, IMP-085).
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

test('CK-126 Other items: add with a unit and no time, log a value; a timed one asks for its number', async ({
  browser,
}) => {
  const hour = Number(utcToLocal(Date.now(), ZONE).hhmm.slice(0, 2));
  test.skip(hour >= 23, 'the timed dose would cross midnight in Dad’s zone');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();

  // FR-1101: Other, a name, a unit, no time.
  await page.goto('/schedule');
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.locator('label', { hasText: 'Other' }).click();
  await expect(page.getByRole('radio', { name: 'Other' })).toBeChecked();
  await page.getByLabel('Name').fill('Blood sugar');
  await page.getByLabel('Unit (optional)').fill('mg/dL');
  await expect(page.getByLabel('Time 1', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Dose (optional)')).toHaveCount(0);
  await axe(page, 'other-form');
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page.getByRole('link', { name: /Blood sugar/ })).toContainText('Anytime');

  // FR-1103/FR-1104/FR-1105: its own section on Today; the entry shows Dad's time and who.
  await page.goto('/');
  const section = page.getByRole('region', { name: 'Blood sugar today' });
  await expect(section).toHaveCount(0); // 003 FR-282: shown once something is logged
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Blood sugar', exact: true })
    .click();
  await page.getByLabel('Blood sugar (mg/dL)').fill('132.5');
  await page.getByLabel('Note (optional)').fill('before lunch');
  await axe(page, 'value-sheet');
  await page.getByRole('button', { name: 'Save' }).click();
  const entries = section.getByRole('list', { name: 'Blood sugar entries' });
  await expect(entries).toContainText('132.5 mg/dL');
  await expect(entries).toContainText('“before lunch”');
  await expect(entries).toContainText('Omar');
  await axe(page, 'today-with-other');

  // FR-1102/FR-1104: a timed Other item with a unit asks for the number on its dose row.
  // A dose only exists from when the item was added, so put it a few minutes ahead.
  const due = utcToLocal(Date.now() + 5 * 60_000, ZONE).hhmm;
  const add = await page.request.post('/api/schedule', {
    data: { kind: 'custom', name: 'Weight', unit: 'kg', times: [due] },
  });
  expect(add.status()).toBe(201);
  await page.reload();
  await page.getByRole('button', { name: /^Enter kg: Weight/ }).click();
  await page.getByLabel('Weight (kg)').fill('71.4');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('71.4 kg')).toBeVisible();

  // FR-1110: it is in the export's other.csv list.
  await page.goto('/export');
  await expect(page.getByText('other.csv')).toBeVisible();
  await ctx.close();
});
