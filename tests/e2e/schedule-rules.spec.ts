// 2026-12-23 (IMP-273, IMP-284, IMP-285, IMP-287): the item form's schedule rules on a phone.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';
const clock = (min: number) => utcToLocal(Date.now() + min * 60_000, ZONE).hhmm;

async function axe(page: Page, what: string) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`),
    what,
  ).toEqual([]);
}

test('CK-147 FR-147 FR-148: the High-alert tick follows the name; one empty time; the name limit', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/schedule/new');
  const tick = page.getByRole('checkbox', { name: 'High-alert medicine' });
  await expect(tick).toHaveCount(0);
  await page.getByText('Insulin', { exact: true }).click();
  await expect(tick).toBeChecked();
  await page.getByText('Medicine', { exact: true }).click();
  await expect(tick).not.toBeChecked();
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('Lantus');
  await expect(tick).toBeChecked();
  await axe(page, 'high-alert tick');

  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page.getByText('Pick a time.', { exact: true })).toBeVisible();
  await name.fill('L'.repeat(40));
  await expect(page.getByText('40 of 40. That is the longest a name can be.')).toBeVisible();

  await name.fill('Test thinner');
  await expect(tick).not.toBeChecked();
  await page.getByText('High-alert medicine', { exact: true }).click();
  await page.getByLabel('Time 1', { exact: true }).fill(clock(90));
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await page.getByRole('link', { name: /Test thinner/ }).click();
  await expect(tick).toBeChecked();
  await ctx.close();
});

test('CK-148 FR-110: an item with a change waiting for tomorrow saves for tomorrow, or starts it all now', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const items = async () => (await (await page.request.get('/api/schedule')).json()).items;
  const item = (await items()).find((i: { name: string }) => i.name === 'Test thinner');
  const put = await page.request.put(`/api/schedule/${item.id}`, {
    data: {
      version: item.version,
      name: item.name,
      doseText: '5 mg',
      times: item.times,
      startsTomorrow: true,
    },
  });
  expect(put.ok()).toBe(true);
  await page.goto(`/schedule/${item.id}`);
  await expect(page.getByText('This item already has a change starting tomorrow.')).toBeVisible();
  await axe(page, 'waiting change');
  await page.getByLabel('Usually done by (optional)').fill('Mom');
  await page.getByRole('button', { name: 'Save for tomorrow' }).click();
  await expect(page.getByRole('link', { name: /Test thinner/ })).toContainText(
    'changes start tomorrow',
  );
  const dose = async () =>
    (await (await page.request.get('/api/today')).json()).doses.find(
      (d: { itemId: string }) => d.itemId === item.id,
    );
  expect(await dose()).toMatchObject({ doseText: null, usualBy: null });

  await page.getByRole('link', { name: /Test thinner/ }).click();
  await page.getByRole('button', { name: 'Start everything now' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  expect(await dose()).toMatchObject({ doseText: '5 mg', usualBy: 'Mom' });
  await page.goto('/schedule/changes');
  await expect(
    page.getByText(/started the waiting change to Test thinner early/).first(),
  ).toBeVisible();
  await ctx.close();
});

test('CK-149 FR-139: an overdue dose moved ahead is one row, "Moved from"', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  const items = (await (await page.request.get('/api/schedule')).json()).items;
  const old = items.find((i: { name: string }) => i.name === 'Test thinner');
  await page.request.delete(`/api/schedule/${old.id}`, { data: { version: old.version } });
  const add = await page.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'Moved pills', times: [clock(-60)], countToday: true },
  });
  const item = await add.json();
  await page.goto(`/schedule/${item.id}`);
  await page.getByLabel('Time 1', { exact: true }).fill(clock(60));
  await page.getByRole('button', { name: 'Save changes' }).click();
  const ask = page.getByRole('region', { name: 'When should this change start?' });
  await expect(ask).toContainText('dose is not marked yet. With Start now it moves to');
  await expect(ask.getByRole('button').first()).toHaveText('Start now');
  await axe(page, 'moves an open dose');
  await ask.getByRole('button', { name: 'Start now' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await page.goto('/');
  await expect(page.locator('[data-moved-from]')).toHaveCount(1);
  await expect(page.locator('[data-moved-from]')).toContainText('Moved from');
  await axe(page, 'today, moved dose');
  await ctx.close();
});
