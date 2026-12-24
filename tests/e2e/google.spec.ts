// 018 TG-1807: linking, signing in and the admin gate on a phone, against a stand-in for Google that
// this file runs. The third e2e server (scripts/e2e-server.sh google) is the only one with Google on.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';

test.describe.configure({ mode: 'serial' });

const PIN = '482915';
const FAKE = Number(process.env.E2E_FAKE_GOOGLE_PORT);
const ACCOUNTS = [
  { sub: 'sub-omar', email: 'omar@example.test', name: 'Omar N' },
  { sub: 'sub-aisha', email: 'a.very.long.address.for.aisha@example.test', name: 'Aisha' },
  { sub: 'sub-else', email: 'someone.else@example.test', name: 'Omar' },
];
const [OMAR, AISHA, ELSE] = ACCOUNTS.map((a) => a.email) as [string, string, string];

let google: Server;
let join = '';

/** Google's account page, token endpoint and keys, as plainly as they can be. */
test.beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { account: (typeof ACCOUNTS)[number]; nonce: string }>();
  google = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url!, `http://localhost:${FAKE}`);
      const q = url.searchParams;
      if (url.pathname === '/auth') {
        const to = (more: Record<string, string>) => {
          const u = new URL(q.get('redirect_uri')!);
          u.search = new URLSearchParams({ state: q.get('state')!, ...more }).toString();
          return u.toString().replaceAll('&', '&amp;');
        };
        const links = ACCOUNTS.map((account, i) => {
          const code = `code-${i}-${q.get('nonce')}`;
          codes.set(code, { account, nonce: q.get('nonce')! });
          return `<p><a href="${to({ code })}">${account.email}</a></p>`;
        });
        res.setHeader('Content-Type', 'text/html');
        res.end(
          `<h1>Choose an account</h1>${links.join('')}<a href="${to({ error: 'access_denied' })}">Cancel</a>`,
        );
      } else if (url.pathname === '/token') {
        let body = '';
        for await (const part of req) body += String(part);
        const { account, nonce } = codes.get(new URLSearchParams(body).get('code')!)!;
        const id_token = await new SignJWT({ ...account, email_verified: true, nonce })
          .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
          .setIssuer('https://accounts.google.com')
          .setAudience('e2e-client-id')
          .setExpirationTime('1d') // the server's clock is moved on in these tests
          .sign(privateKey);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ id_token, access_token: 'unused' }));
      } else {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ keys: [jwk] }));
      }
    })();
  });
  await new Promise<void>((done) => google.listen(FAKE, done));
});
test.afterAll(() => new Promise((done) => google.close(done)));

async function axe(page: Page, screen: string) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(r.violations.map((v) => `${screen}: ${v.id} ${v.help}`)).toEqual([]);
  // NFR-1804: and nothing runs off the side of the phone.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
}

const phones = new Map<string, Page>();
async function phone(browser: Browser, who: string): Promise<Page> {
  const kept = phones.get(who);
  if (kept) return kept;
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  phones.set(who, page);
  return page;
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Every sheet is closed, and its step in the history is gone (003 FR-287): safe to move on. */
const closed = async (page: Page) => {
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForFunction(() => !(history.state as { sheet?: boolean } | null)?.sheet);
};
const ok = async (page: Page) => {
  await button(page, 'OK').click();
  await closed(page);
};
const choose = (page: Page, email: string) => page.getByRole('link', { name: email }).click();
const later = async (page: Page, minutes: number) => {
  const { now } = (await (await page.request.get('/api/me')).json()) as { now: string };
  const r = await page.request.post('/api/e2e/clock', {
    data: { now: new Date(Date.parse(now) + minutes * 60_000).toISOString() },
  });
  expect(r.status()).toBe(200);
};

test('CK-1810 FR-1810 FR-1831 FR-1850 an admin links from Family; Cancel links nothing', async ({
  browser,
  baseURL,
}) => {
  const page = await phone(browser, 'omar');
  const made = await page.request.post('/api/setup', {
    data: {
      setupCode: 'e2e-setup-code',
      recipientName: 'Dad',
      timeZone: 'America/New_York',
      adminName: 'Omar',
      pin: PIN,
    },
  });
  expect(made.status()).toBe(201);
  join = new URL(((await made.json()) as { inviteUrl: string }).inviteUrl).pathname;

  await page.goto('/family');
  await expect(page.getByText(/^Link a Google account so only you can use admin/)).toBeVisible();
  await expect(button(page, 'Sign in with Google')).toBeVisible();
  await axe(page, 'family, not linked');

  await button(page, 'Sign in with Google').click();
  await choose(page, OMAR);
  const sheet = page.getByRole('dialog', { name: `Link ${OMAR} to Omar?` });
  await expect(sheet).toBeVisible();
  // NFR-1801: no code, state or address of the account left in the address bar.
  expect(page.url()).toBe(`${baseURL}/family`);
  await expect(sheet.getByRole('button').first()).toHaveText('Cancel');
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await axe(page, 'link sheet');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await closed(page);
  await page.reload();
  await expect(button(page, 'Link Google')).toBeVisible();

  await button(page, 'Link Google').click();
  await choose(page, OMAR);
  await sheet.getByRole('button', { name: 'Link', exact: true }).click();
  await closed(page);
  await expect(page.getByText(OMAR)).toBeVisible();
  await expect(button(page, 'Unlink Google')).toBeVisible();
  // FR-1833.
  await expect(
    page.getByText('Add a second admin in case this Google account is lost.'),
  ).toBeVisible();
  await axe(page, 'family, linked');
});

test('CK-1850 FR-1850 no Google script in the page, and the policy is unchanged', async ({
  request,
}) => {
  const r = await request.get('/family');
  expect(await r.text()).not.toMatch(/google/i);
  const policy = readFileSync('public/_headers', 'utf8').match(/Content-Security-Policy: (.+)/)![1];
  expect(r.headers()['content-security-policy']).toBe(policy);
  expect(policy).not.toMatch(/google/i);
});

test('CK-1820 CK-1813 NFR-1806 a member joins with the PIN as before, and may link', async ({
  browser,
}) => {
  const page = await phone(browser, 'aisha');
  await page.goto(join);
  const pin = page.getByLabel('Enter the family PIN');
  await expect(pin).toBeVisible();
  // FR-1820: below the PIN path.
  const google = button(page, 'Admin? Sign in with Google');
  await expect(google).toBeVisible();
  expect((await google.boundingBox())!.y).toBeGreaterThan(
    (await button(page, 'Continue').boundingBox())!.y,
  );
  await axe(page, 'join');
  await pin.fill(PIN);
  if (await button(page, 'Continue').isVisible()) await button(page, 'Continue').click();
  await page.getByLabel('Your name').fill('Aisha');
  await button(page, 'Join as a new member').click();
  await expect(page).toHaveURL(/\/welcome$/);
  for (const path of ['/', '/history', '/schedule']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByText(/google/i)).toHaveCount(0);
  }

  await page.goto('/family');
  await expect(page.getByText('You are a member.')).toBeVisible();
  await expect(button(page, 'Link Google')).toHaveCount(0); // the notice is for admins
  await button(page, 'Sign in with Google').click();
  // FR-1812: an account someone else has.
  await choose(page, OMAR);
  await button(page, 'Link').click();
  await expect(page.getByText(`${OMAR} is already linked to Omar.`)).toBeVisible();
  await button(page, 'Cancel').click();
  await closed(page);
  await button(page, 'Sign in with Google').click();
  await choose(page, AISHA);
  await axe(page, 'link sheet, long address');
  await button(page, 'Link').click();
  await expect(page.getByText(AISHA)).toBeVisible();
  await expect(page.getByText('You are a member.')).toBeVisible();
});

test('CK-1821 CK-1822 CK-1854 a new phone signs in with Google; other endings change nothing', async ({
  browser,
}) => {
  const page = await phone(browser, 'new');
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Ask the family for the invite link' }),
  ).toBeVisible();
  await axe(page, 'signed out');

  // Back to the screen it started from, with the reason.
  await page.goto(join);
  await button(page, 'Admin? Sign in with Google').click();
  await choose(page, 'Cancel');
  await expect(page.getByText('Google sign-in was cancelled. Nothing changed.')).toBeVisible();
  await axe(page, 'cancelled');
  await ok(page);
  await expect(page).toHaveURL(new RegExp(`${join}$`));
  await expect(page.getByLabel('Enter the family PIN')).toBeVisible();

  await button(page, 'Admin? Sign in with Google').click();
  await choose(page, ELSE);
  await expect(
    page.getByText(
      'This Google account is not linked to anyone in this family. Join with the invite link and PIN, then link it in Family.',
    ),
  ).toBeVisible();
  await ok(page);
  expect((await page.request.get('/api/me')).status()).toBe(401);

  await page.goto('/');
  await button(page, 'Admin? Sign in with Google').click();
  await choose(page, OMAR);
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto('/family');
  await expect(page.getByText('You are an admin.')).toBeVisible();
});

test('CK-1830 CK-1834 after 30 minutes an admin tool asks for Google, and returns here', async ({
  browser,
}) => {
  const page = await phone(browser, 'omar');
  await later(page, 31);
  await page.goto('/');
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0); // FR-1834: only admin tools ask

  await page.goto('/invite');
  await button(page, 'Make a new link').click();
  await button(page, 'Yes, make a new link').click();
  const ask = page.getByRole('dialog', { name: 'Sign in with Google to use admin tools' });
  await expect(ask).toBeVisible();
  await axe(page, 'google needed');
  await ask.getByRole('button', { name: 'Not now' }).click();
  await closed(page);
  await expect(page.getByText('Sign in with Google to use admin tools.')).toBeVisible();

  await button(page, 'Yes, make a new link').click();
  await ask.getByRole('button', { name: 'Sign in with Google' }).click();
  await choose(page, ELSE);
  await expect(page.getByText(/^That is not the Google account linked to your name/)).toBeVisible();
  await ok(page);
  await button(page, 'Make a new link').click();
  await button(page, 'Yes, make a new link').click();
  await ask.getByRole('button', { name: 'Sign in with Google' }).click();
  await choose(page, OMAR);
  await expect(page.getByRole('dialog', { name: 'Admin tools are open' })).toBeVisible();
  await axe(page, 'confirmed');
  await ok(page);
  await expect(page).toHaveURL(/\/invite$/);
  const before = join;
  const rotated = page.waitForResponse('**/api/circle/invite/rotate');
  await button(page, 'Make a new link').click();
  await button(page, 'Yes, make a new link').click();
  const { inviteUrl } = (await (await rotated).json()) as { inviteUrl: string };
  join = new URL(inviteUrl).pathname;
  expect(join).not.toBe(before);
});

test('CK-1814 CK-1833 the last linked admin cannot unlink; a member can', async ({ browser }) => {
  const omar = await phone(browser, 'omar');
  await omar.goto('/family');
  await button(omar, 'Unlink Google').click();
  const sheet = omar.getByRole('dialog', { name: 'Unlink Google?' });
  await axe(omar, 'unlink');
  await sheet.getByRole('button', { name: 'Unlink Google' }).click();
  await expect(sheet.getByText('Link another admin first.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(omar.getByText(OMAR)).toBeVisible();

  const aisha = await phone(browser, 'aisha');
  await aisha.goto('/family');
  await button(aisha, 'Unlink Google').click();
  await aisha.getByRole('dialog').getByRole('button', { name: 'Unlink Google' }).click();
  await expect(aisha.getByText(AISHA)).toHaveCount(0);
  await expect(button(aisha, 'Sign in with Google')).toBeVisible();
});

test('CK-1840 once an admin is linked, the way back in is Google, not the setup code', async ({
  browser,
}) => {
  const page = await phone(browser, 'lost');
  await page.goto(join);
  await page.getByLabel('Enter the family PIN').fill(PIN);
  if (await button(page, 'Continue').isVisible()) await button(page, 'Continue').click();
  await page.getByRole('button', { name: /^Omar/ }).click();
  await expect(page.getByRole('heading', { name: "Is this Omar's phone?" })).toBeVisible();
  await expect(page.getByRole('button', { name: /setup code/ })).toHaveCount(0);
  await axe(page, 'claim');
  await button(page, 'Admin? Sign in with Google').click();
  await choose(page, OMAR);
  await expect(page).toHaveURL(/\/welcome$/);
});
