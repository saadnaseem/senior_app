// Audit of 2026-12-13 (IMP-166 to IMP-169): layout at the Largest text size on a 390px phone,
// names that are never cut mid-word, whole dates on the report, and a long search.
import { expect, test } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
const OWNER_STATE = '.wrangler/e2e/owner.json';

test('CK-344 FR-344 a reading keeps its width at Largest; Edit and Remove sit under it', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/');
  const made = await page.request.post('/api/measurements', {
    data: { kind: 'urine', volumeMl: 1250, note: 'audit' },
  });
  expect(made.status()).toBe(201);
  const id = (await made.json()).id as string;
  await page.addInitScript(() => localStorage.setItem('care.textSize', 'largest'));
  await page.reload();
  const row = page.getByRole('listitem').filter({ hasText: '1,250 mL' }).first();
  await expect(row).toBeVisible();
  const value = await row.getByText('1,250 mL', { exact: true }).boundingBox();
  // One line of 22px bold at 125%, not a column of single characters.
  expect(value!.height).toBeLessThan(45);
  expect(value!.width).toBeGreaterThan(100);
  const edit = await row.getByRole('button', { name: /^Edit/ }).boundingBox();
  expect(edit!.y).toBeGreaterThan(value!.y + value!.height - 1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.request.delete(`/api/measurements/${id}`);
  await ctx.close();
});

test('CK-257 FR-257 a one-word name is never cut for the kind tag', async ({ browser }) => {
  const ctx = await browser.newContext({
    storageState: OWNER_STATE,
    viewport: { width: 375, height: 812 },
  });
  const page = await ctx.newPage();
  await page.goto('/');
  const made = await page.request.post('/api/schedule', {
    data: { kind: 'medicine', name: 'Atorvastatin', times: ['23:58'] },
  });
  expect(made.status()).toBe(201);
  const item = await made.json();
  for (const path of ['/schedule', '/']) {
    await page.goto(path);
    const name = page.getByText('Atorvastatin', { exact: true }).first();
    await expect(name).toBeVisible();
    // One line: a second line would be about twice as tall.
    expect((await name.boundingBox())!.height).toBeLessThan(36);
  }
  await page.request.delete(`/api/schedule/${item.id}`, { data: { version: item.version } });
  await ctx.close();
});

test('CK-936 FR-936 the report dates show whole; CK-725 a 60-character search answers', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  await page.goto('/report');
  const from = await page.getByLabel('From', { exact: true }).boundingBox();
  const to = await page.getByLabel('To', { exact: true }).boundingBox();
  expect(to!.y).toBeGreaterThan(from!.y + from!.height - 1);
  expect(from!.width).toBeGreaterThan(300);

  await page.goto('/history/activity');
  await page.getByLabel('Search').fill('x'.repeat(60));
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('Nothing matches these filters.')).toBeVisible();
  await ctx.close();
});
