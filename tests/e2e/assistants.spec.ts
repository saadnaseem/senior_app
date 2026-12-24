// 014 TG-1409 (IMP-281, IMP-282): the switch, a real connection through the connect page, and
// Disconnect, on a phone.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

test.describe.configure({ mode: 'serial' });

const OWNER_STATE = '.wrangler/e2e/owner.json';
const CALLBACK = 'http://localhost:9/callback';
const VERIFIER = 'a-code-verifier-that-is-long-enough-for-pkce-0123456789';
const OFF = 'AI assistants are turned off for this family.';

async function axe(page: Page, screen: string) {
  // As in claim.spec.ts: scanned mid-page, a button can sit behind the fixed tab bar.
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${screen}: ${v.id} ${v.help}`)).toEqual([]);
}
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('CK-1401 CK-1403 CK-1405 turn on, connect, disconnect', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('/family');
  await page.getByRole('button', { name: 'AI assistants' }).click();
  await expect(page.getByRole('heading', { name: 'AI assistants are off' })).toBeVisible();
  await axe(page, 'assistants off');

  // FR-1435: Help and the PIN form say what a connected assistant means.
  await page.goto('/help');
  await expect(page.getByText(/except an AI assistant a member has connected/)).toBeVisible();
  await page.goto('/invite');
  await page.getByRole('button', { name: 'Change the PIN' }).click();
  await expect(page.getByText('AI assistants are disconnected.')).toBeVisible();
  await page.goto('/assistants');

  const made = await page.request.post('/oauth/register', {
    data: {
      client_name: 'Claude',
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: 'none',
    },
  });
  expect(made.status()).toBe(201);
  const { client_id } = (await made.json()) as { client_id: string };
  const authorize = `/oauth/authorize?${new URLSearchParams({
    response_type: 'code',
    client_id,
    redirect_uri: CALLBACK,
    code_challenge: createHash('sha256').update(VERIFIER).digest('base64url'),
    code_challenge_method: 'S256',
    scope: 'log',
    state: 'xyz',
  })}`;

  // FR-1401: the connect page says it is off.
  await page.goto(authorize);
  await expect(page.getByRole('heading', { name: OFF })).toBeVisible();
  await axe(page, 'connect, off');

  // Turning it on says where the readings go; Cancel changes nothing.
  await page.goto('/assistants');
  await page.getByRole('button', { name: 'Turn on' }).click();
  const on = page.getByRole('dialog', { name: 'Turn on AI assistants?' });
  await expect(on.getByText(/goes to the company that runs the assistant/)).toBeVisible();
  await axe(page, 'turn on');
  await on.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'AI assistants are off' })).toBeVisible();
  await page.getByRole('button', { name: 'Turn on' }).click();
  await on.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('heading', { name: 'AI assistants are on' })).toBeVisible();
  await expect(page.getByText(`${baseURL}/mcp`)).toBeVisible();
  await expect(page.getByText('No assistant is connected.')).toBeVisible();
  expect(await fits(page)).toBe(true);

  // FR-1403: the page's style loads under its policy, and Allow reaches the assistant's address.
  await page.goto(authorize);
  await expect(
    page.getByRole('heading', { name: /^Let Claude log for .+ as Omar\?$/ }),
  ).toBeVisible();
  const allow = page.getByRole('button', { name: 'Allow' });
  await expect(allow).toHaveCSS('background-color', 'rgb(29, 78, 137)');
  expect(await fits(page)).toBe(true);
  await axe(page, 'connect');
  const back = page.waitForRequest((r) => r.url().startsWith(CALLBACK));
  await allow.click();
  const code = new URL((await back).url()).searchParams.get('code')!;
  expect(code).toBeTruthy();
  const t = await page.request.post('/oauth/token', {
    form: {
      grant_type: 'authorization_code',
      code,
      client_id,
      redirect_uri: CALLBACK,
      code_verifier: VERIFIER,
    },
  });
  expect(t.status()).toBe(200);
  const { access_token } = (await t.json()) as { access_token: string };
  const call = () =>
    page.request.post('/mcp', {
      headers: {
        Authorization: `Bearer ${access_token}`,
        Accept: 'application/json, text/event-stream',
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'get_day', arguments: {} },
      },
    });
  const day = await call();
  expect(day.status()).toBe(200);
  expect((await day.json()).result.structuredContent.isToday).toBe(true);

  // FR-1405: listed, and cut at the next call.
  await page.goto('/assistants');
  await expect(page.getByText(/last used just now/)).toBeVisible();
  await axe(page, 'assistants on');
  await page.getByRole('button', { name: 'Disconnect Claude, yours' }).click();
  const cut = page.getByRole('dialog', { name: 'Disconnect Claude?' });
  await cut.getByRole('button', { name: 'Disconnect Claude' }).click();
  await expect(page.getByText('Claude is disconnected.')).toBeVisible();
  await expect(page.getByText('No assistant is connected.')).toBeVisible();
  expect((await call()).status()).toBe(401);

  await page.getByRole('button', { name: 'Turn off' }).click();
  await page
    .getByRole('dialog', { name: 'Turn off AI assistants?' })
    .getByRole('button', { name: 'Turn off' })
    .click();
  await expect(page.getByRole('heading', { name: 'AI assistants are off' })).toBeVisible();
  await ctx.close();
});
