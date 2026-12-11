// Review 2026-12-09 findings 6 and 10 on a phone: Today says when nobody would be alerted
// (003 FR-263); the family's BP alert limit is set on Alerts and said in the BP sheet (004 FR-340).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';

async function axe(page: Page, screen: string) {
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${screen}: ${v.id} ${v.help}`)).toEqual([]);
}

test('CK-263 FR-263 Today says when nobody at all would be alerted', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/');
  const s = await (await page.request.get('/api/alerts/settings')).json();
  const nobody = s.coverage.phones === 0 && !s.coverage.telegram;
  const card = page.getByText("Nobody will be alerted if Dad's doses are late.");
  if (nobody) {
    await expect(card).toBeVisible();
    await expect(page.getByRole('button', { name: 'Turn on alerts' })).toBeVisible();
  } else {
    await expect(card).toHaveCount(0);
  }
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

  // Turn it off again for the specs after this one.
  await page.goto('/alerts');
  await section.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('Blood pressure alerts are off.')).toBeVisible();
  await ctx.close();
});
