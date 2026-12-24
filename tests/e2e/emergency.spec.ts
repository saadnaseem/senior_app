// 015-emergency at phone size: CK-1505.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const OWNER_STATE = '.wrangler/e2e/owner.json';

async function axe(page: Page, screen: string) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    bad.map(
      (v) => `${screen}: ${v.id} ${v.help} @ ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

test('CK-1505 emergency info: one tap from Today, edit, call link, medicines from the schedule', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  // FR-1501: in the name's row, 48 px.
  const link = page.getByRole('link', { name: 'Emergency info' });
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await link.click();
  await expect(page.getByRole('heading', { name: 'Emergency info', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Medicines' })).toContainText('From');

  await page.getByRole('button', { name: 'Edit emergency info' }).click();
  await page.getByLabel('Allergies').fill('Penicillin (rash)');
  await page.getByRole('button', { name: 'Add a contact' }).click();
  await page.getByLabel('Name').fill('Dr Rahman');
  await page.getByLabel('Phone').fill('call him');
  await page.getByRole('button', { name: 'Save' }).click();
  // FR-1507: the field is named before anything is sent.
  await expect(page.getByText('Use digits, spaces and + ( ) - only')).toBeVisible();
  await page.getByLabel('Phone').fill('+92 21 3486 1234');
  await axe(page, 'emergency-edit');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('Saved. Everyone in the family sees it now.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Allergies' })).toContainText('Penicillin');
  const call = page.getByRole('link', { name: /Call Dr Rahman/ });
  await expect(call).toHaveAttribute('href', 'tel:+922134861234');
  expect((await call.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(page.getByRole('region', { name: 'Changes' })).toContainText('changed allergies');
  await axe(page, 'emergency-view');
  // NFR-220: on a narrow phone a long name keeps its room; the number goes under it.
  await page.getByRole('button', { name: 'Edit emergency info' }).click();
  await page.getByLabel('Name').fill('Dr Abdulrahman Siddiqui Chaudhry');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  const name = (await page.getByText('Dr Abdulrahman Siddiqui Chaudhry').boundingBox())!;
  const long = page.getByRole('link', { name: /Call Dr Abdulrahman/ });
  expect(name.width).toBeGreaterThan(200);
  expect((await long.boundingBox())!.y).toBeGreaterThanOrEqual(name.y + name.height);
  // FR-1508: printed, the tabs and buttons are gone.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Edit emergency info' })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(long).toBeVisible();
  await page.emulateMedia({ media: null });
  // Nothing sideways at phone width.
  const [wide, view] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  expect(wide).toBeLessThanOrEqual(view);
  await ctx.close();
});
