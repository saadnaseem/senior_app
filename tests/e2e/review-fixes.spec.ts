// Review 2026-12-09 findings 6 and 10 on a phone: Today no longer says when nobody would be
// alerted (003 FR-263, owner 2026-12-14); the family's BP alert limit is set on Alerts and said in the BP sheet (004 FR-340).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';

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
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${screen}: ${v.id} ${v.help}`)).toEqual([]);
}

test('CK-263 FR-263 Today does not show the Nobody will be alerted card', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();
  await expect(page.getByText(/Nobody will be alerted/)).toHaveCount(0);
  await ctx.close();
});

test('CK-340 FR-340 an admin sets the BP alert limit; the BP sheet says so before saving', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/alerts');
  const section = page.getByRole('region', { name: 'Blood pressure alert' });
  await expect(section).toContainText('Off.');
  await section.getByLabel('Top number').fill('180');
  await section.getByLabel('Bottom number').fill('120');
  await section.getByRole('button', { name: 'Save limit' }).click();
  await expect(
    page.getByText('Everyone will be told about a reading of 180/120 or higher.'),
  ).toBeVisible();
  await expect(section).toContainText('recorded at 180/120 or higher');
  await axe(page, 'alerts-bp-limit');

  // The sheet on Today, before saving.
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Log a reading' })
    .getByRole('button', { name: 'Blood pressure' })
    .click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Systolic (top)').fill('150');
  await sheet.getByLabel('Diastolic (bottom)').fill('95');
  await expect(sheet.getByText(/at or above the family's alert limit/)).toHaveCount(0);
  await sheet.getByLabel('Diastolic (bottom)').fill('121');
  await expect(
    sheet.getByText("This is at or above the family's alert limit (180/120)."),
  ).toBeVisible();
  await axe(page, 'bp-sheet-over-limit');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await page.waitForFunction(() => !history.state?.sheet); // 003 FR-287: the sheet's step is gone

  // Turn it off again for the specs after this one.
  await page.goto('/alerts');
  await section.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('Blood pressure alerts are off.')).toBeVisible();
  await ctx.close();
});
