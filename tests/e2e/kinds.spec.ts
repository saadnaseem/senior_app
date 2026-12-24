// 002 FR-136/FR-137, 003 FR-257 (D-025, IMP-096): Exercise items, and a kind tag on every row.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { formatHHMM, utcToLocal } from '../../src/shared/tz';
import { ZONE } from './zone';

const OWNER_STATE = '.wrangler/e2e/owner.json';
const MIN = 60_000;
const local = (msFromNow: number) => utcToLocal(Date.now() + msFromNow, ZONE);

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

test('CK-257 FR-136 Exercise is a choice; FR-257/FR-137 kind tags on Today and Schedule', async ({
  browser,
}) => {
  const ahead = local(60 * MIN);
  test.skip(ahead.date !== local(0).date, 'the time would fall tomorrow in Dad’s zone');
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();

  // A second kind to compare with, so this file does not need today.spec.ts to have run.
  const insulin = await ctx.request.post('/api/schedule', {
    data: { kind: 'insulin', name: 'Kinds QA insulin', doseText: '10 units', times: [ahead.hhmm] },
  });
  expect(insulin.status()).toBe(201);

  // FR-136: Exercise in "What is it?", named Walk, with minutes.
  await page.goto('/schedule/new');
  await page.locator('label', { hasText: /^Exercise$/ }).click();
  await expect(page.getByRole('radio', { name: 'Exercise' })).toBeChecked();
  await expect(page.getByLabel('Name')).toHaveValue('Walk');
  await expect(page.getByRole('button', { name: /Use Blood sugar/ })).toHaveCount(0);
  await page.getByLabel('Name').fill('Kinds QA walk');
  await page.getByLabel('Unit (optional)').fill('minutes');
  await page.getByRole('button', { name: 'Add a time' }).click();
  await page.getByLabel('Time 1', { exact: true }).fill(ahead.hhmm);
  await page.getByRole('button', { name: 'Add to the schedule' }).click();
  await expect(page).toHaveURL(/\/schedule$/);

  // FR-137: Schedule shows each item's tag.
  const walkRow = page.getByRole('link', { name: /Kinds QA walk/ }).first();
  await expect(walkRow.locator('[data-kind="exercise"]')).toHaveText('Exercise');
  await expect(page.locator('[data-kind="insulin"]').first()).toHaveText('Insulin');
  // 003 FR-283 (D-033): the row has its kind's coloured edge.
  await expect(walkRow).toHaveAttribute('data-edge', 'exercise');
  await axe(page, 'schedule-tags');

  // FR-257: Today shows the tag beside the name, and the chip still carries the status.
  await page.goto('/');
  const row = page.locator('li', { hasText: 'Kinds QA walk' });
  // The word is for screen readers only.
  await expect(row.locator('[data-kind="exercise"]')).toHaveText('Exercise');
  await expect(row.locator('[data-kind="exercise"] .sr-only')).toHaveText('Exercise');
  await expect(row).toContainText(formatHHMM(ahead.hhmm));
  // FR-283: an 8px edge in the kind's colour on every dose row; kinds differ, never a status.
  const edges = await page.locator('[data-edge]').evaluateAll((els) =>
    els.map((e) => ({
      edge: e.getAttribute('data-edge'),
      width: getComputedStyle(e).borderLeftWidth,
      color: getComputedStyle(e).borderLeftColor,
    })),
  );
  expect(edges.find((e) => e.edge === 'exercise')).toBeTruthy();
  for (const e of edges) expect(e.width).toBe('8px');
  const byKind = new Map(edges.map((e) => [e.edge, e.color]));
  expect(new Set(byKind.values()).size).toBe(byKind.size);
  for (const c of byKind.values()) {
    expect(['rgb(31, 107, 69)', 'rgb(245, 185, 58)', 'rgb(164, 35, 28)']).not.toContain(c);
  }
  const kinds = await page.locator('[data-kind]').evaluateAll((els) =>
    els.map((e) => ({
      kind: e.getAttribute('data-kind'),
      bg: getComputedStyle(e).backgroundColor,
      color: getComputedStyle(e).color,
      width: e.getBoundingClientRect().width,
    })),
  );
  expect(kinds.length).toBeGreaterThan(1);
  // Never a status colour: green, amber, red tints or the blue Later tint.
  const STATUS = [
    'rgb(221, 240, 228)',
    'rgb(255, 233, 176)',
    'rgb(252, 224, 220)',
    'rgb(227, 236, 247)',
  ];
  for (const k of kinds) {
    expect(STATUS).not.toContain(k.bg);
    // D-027: icon only, no visible word.
    expect(k.width).toBeLessThanOrEqual(34);
  }
  await axe(page, 'today-tags');

  // Dark mode keeps every tag readable.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(row.locator('[data-kind="exercise"]')).toBeVisible();
  await axe(page, 'today-tags-dark');
  await page.goto('/schedule');
  await axe(page, 'schedule-tags-dark');
  await ctx.close();
});
