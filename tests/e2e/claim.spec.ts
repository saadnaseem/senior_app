// 001 FR-057 to FR-059 (IMP-001, D-028): an existing name only on a phone it has used; any other
// phone asks an admin, who lets it in or declines.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe.configure({ mode: 'serial' });

const OWNER_STATE = '.wrangler/e2e/owner.json';
const circle = () =>
  JSON.parse(readFileSync('.wrangler/e2e/circle.json', 'utf8')) as {
    inviteUrl: string;
    pin: string;
  };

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

/** A phone that has never been used by Omar picks Omar and asks an admin. */
async function askAsOmar(page: Page) {
  const { inviteUrl, pin } = circle();
  await page.goto(inviteUrl);
  await page.getByLabel('Enter the family PIN').fill(pin);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Omar', exact: true }).click();
  await expect(page.getByRole('heading', { name: "Is this Omar's phone?" })).toBeVisible();
  await page.getByRole('button', { name: 'Ask an admin to let me in' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting for an admin' })).toBeVisible();
}

test('CK-057 CK-058 CK-059 a new phone asks, the admin lets it in, it signs in by itself', async ({
  browser,
}) => {
  const ownerCtx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const strangerCtx = await browser.newContext({ serviceWorkers: 'block' });
  const owner = await ownerCtx.newPage();
  const stranger = await strangerCtx.newPage();

  const { inviteUrl, pin } = circle();
  await stranger.goto(inviteUrl);
  await stranger.getByLabel('Enter the family PIN').fill(pin);
  await stranger.getByRole('button', { name: 'Continue' }).click();
  await stranger.getByRole('button', { name: 'Omar', exact: true }).click();
  // FR-057: refused before anything is sent; two ways on, and the owner's way for an admin.
  await expect(stranger.getByRole('heading', { name: "Is this Omar's phone?" })).toBeVisible();
  await expect(stranger.getByRole('button', { name: "I'm not Omar: go back" })).toBeVisible();
  await expect(
    stranger.getByRole('button', { name: "I'm the owner: use the setup code" }),
  ).toBeVisible();
  await axe(stranger, 'claim');
  await stranger.getByRole('button', { name: 'Ask an admin to let me in' }).click();
  await expect(stranger.getByRole('heading', { name: 'Waiting for an admin' })).toBeVisible();
  await expect(stranger.getByText(/Ask Omar to open Family/)).toBeVisible();
  await axe(stranger, 'waiting');

  // FR-058: reopening the link on the same phone picks the request up again.
  await stranger.reload();
  await expect(stranger.getByRole('heading', { name: 'Waiting for an admin' })).toBeVisible();

  // FR-059: the admin sees it on Family and lets it in after a confirmation.
  await owner.goto('/family');
  await expect(owner.getByRole('heading', { name: 'Waiting to sign in' })).toBeVisible();
  await expect(owner.getByText('A new phone wants to sign in as Omar')).toBeVisible();
  // FR-069 (IMP-268): which phone and when, and, for the admin's own name, a question.
  await expect(owner.getByText(/^\S.* · \d{1,2}:\d{2} [AP]M · just now$/)).toBeVisible();
  await expect(owner.getByText('Is this you on a new phone?')).toBeVisible();
  await owner.getByRole('button', { name: 'Let in: Omar' }).click();
  const sheet = owner.getByRole('dialog', { name: 'Let this phone in as Omar?' });
  await expect(sheet.getByText('Only do this if it is your own new phone')).toBeVisible();
  await axe(owner, 'let-in sheet');
  await sheet.getByRole('button', { name: 'Let in', exact: true }).click();
  await expect(owner.getByText("Done. Omar's phone signs in by itself")).toBeVisible();
  await expect(owner.getByRole('heading', { name: 'Waiting to sign in' })).toHaveCount(0);

  // The waiting phone moves on within one check (5 s).
  await expect(stranger.getByRole('heading', { name: 'Get alerts on this phone?' })).toBeVisible({
    timeout: 10_000,
  });
  await stranger.getByRole('button', { name: 'Not now' }).click();
  await expect(stranger.getByRole('heading', { level: 1, name: 'Dad', exact: true })).toBeVisible();
  await stranger.goto('/family');
  await expect(stranger.getByText('You · active now')).toBeVisible();
  await ownerCtx.close();
  await strangerCtx.close();
});

test('CK-059 a declined phone is told, and can start again', async ({ browser }) => {
  const ownerCtx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const otherCtx = await browser.newContext({ serviceWorkers: 'block' });
  const owner = await ownerCtx.newPage();
  const other = await otherCtx.newPage();
  await askAsOmar(other);

  await owner.goto('/family');
  await owner.getByRole('button', { name: 'Decline: Omar' }).click();
  await expect(owner.getByText('Declined. That phone was not let in as Omar.')).toBeVisible();

  await expect(other.getByRole('heading', { name: 'An admin said no' })).toBeVisible({
    timeout: 10_000,
  });
  await axe(other, 'declined');
  await other.getByRole('button', { name: 'Start again' }).click();
  await expect(other.getByLabel('Enter the family PIN')).toBeVisible();
  await ownerCtx.close();
  await otherCtx.close();
});
