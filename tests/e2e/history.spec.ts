import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addDays, utcToLocal } from '../../src/shared/tz';

const OWNER_STATE = '.wrangler/e2e/owner.json';
const ZONE = 'Asia/Karachi';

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

// The e2e chart starts today, so History has one day; past days are covered by the API tests.
test('CK-84 History tab: today’s summary, the day view with its log, unknown days', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const today = utcToLocal(Date.now(), ZONE).date;

  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'History' })
    .click();
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  const days = page.getByRole('list', { name: 'Care days' });
  await expect(days.getByRole('listitem')).toHaveCount(1);
  await expect(days.getByRole('link')).toContainText('Today');
  await expect(days.getByRole('link')).toContainText(/\d+ of \d+ given|No doses/);
  await expect(page.getByRole('button', { name: 'Show older days' })).toHaveCount(0);
  await axe(page, 'history');

  // FR-710: today's row opens the Today screen.
  await days.getByRole('link').click();
  await expect(page).toHaveURL(/\/$/);

  // FR-703/FR-704: the day view lists doses and everything recorded.
  await page.goto(`/history/${today}`);
  await expect(page.getByRole('list', { name: 'Doses this day' })).toBeVisible();
  const log = page.getByRole('list', { name: 'Log' });
  await expect(log.getByRole('listitem').first()).toBeVisible();
  await expect(log).toContainText(/Marked .* given|Added urine/);
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeDisabled();
  await axe(page, 'day');

  // FR-708: a day before the chart started.
  await page.goto(`/history/${addDays(today, -1)}`);
  await expect(page.getByText('That day is not in the care chart.')).toBeVisible();
  await ctx.close();
});
