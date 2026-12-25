import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';

const OWNER_STATE = '.wrangler/e2e/owner.json';
const SHOTS = process.env.COMPANION_SHOTS;

async function check(page: Page, screen: string) {
  // Scanned at the bottom, so nothing sits under the fixed tab bar (IMP-085).
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await page.evaluate(() => window.scrollTo(0, 0));
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${screen}: ${v.id} @ ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual(
    [],
  );
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide, `${screen} scrolls sideways`).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${screen}.png` });
}

test('CK-1901 Companion: off until an admin turns it on; talk, danger, get help, I’m on it', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: OWNER_STATE });
  const page = await ctx.newPage();
  // Stands in for our server's end of the talk; everything else is the real app.
  let line: WebSocketRoute | null = null;
  const urls: string[] = [];
  const got: string[] = [];
  let pieces = 0;
  await page.routeWebSocket(/\/api\/companion\/talk/, (ws) => {
    line = ws;
    urls.push(ws.url());
    ws.onMessage((m) => {
      if (typeof m === 'string') got.push(m);
      else {
        pieces++;
        expect(m.byteLength).toBe(3200); // a tenth of a second at 16 kHz
      }
    });
    ws.send('{"t":"ready"}');
  });
  // FR-1934 (IMP-360): his phone's live socket is dead, so nothing tells it someone is on it.
  await page.routeWebSocket(/\/api\/live/, () => {});
  const tell = (m: object) => line!.send(JSON.stringify(m));
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  // FR-1901: no button and no way in while it is off.
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Emergency info', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Companion', exact: true })).toHaveCount(0);
  await page.goto('/companion');
  await expect(page.getByText('Companion is off.')).toBeVisible();
  await page.goto('/family');
  await button('Turn on Companion').click();
  await button('Turn on').click();
  await expect(page.getByText('Type the number.')).toBeVisible();
  await expect(page.getByText('Turn on billing first.')).toBeVisible();
  await page.getByLabel('Emergency number').fill('115');
  await page.getByRole('checkbox', { name: /billing is on/ }).check();
  await check(page, 'companion-turn-on');
  await button('Turn on').click();
  await expect(page.getByRole('heading', { name: 'Companion: on', exact: true })).toBeVisible();

  // FR-1902: the upper right corner, on the first screen, with Emergency info still there.
  await page.goto('/');
  const link = page.getByRole('link', { name: 'Companion', exact: true });
  await expect(link).toBeVisible();
  await expect(page.getByRole('link', { name: 'Emergency info', exact: true })).toBeInViewport();
  const box = (await link.boundingBox())!;
  const name = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(box.height).toBeGreaterThanOrEqual(48);
  expect(box.x + box.width).toBeGreaterThan(width - 30);
  expect(Math.abs(box.y + box.height / 2 - (name.y + name.height / 2))).toBeLessThan(12);
  await check(page, 'companion-today');
  await link.click();

  // FR-1904: said before the first talk.
  await expect(page.getByText('An AI, not a doctor. Google hears it.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Call emergency/ })).toHaveAttribute(
    'href',
    'tel:115',
  );
  await check(page, 'companion-idle');
  await button('Talk').click();
  await expect(page.getByRole('status').getByText('Listening')).toBeVisible();
  expect(urls).toHaveLength(1);
  await expect.poll(() => pieces).toBeGreaterThan(5);

  // FR-1910: his voice up, its words large; FR-1924: the chart's own lines.
  tell({ t: 'thinking' });
  await expect(page.getByText('Thinking…')).toBeVisible();
  tell({ t: 'chart', lines: ['Blood pressure 131/82: Thursday, 8:15 AM'] });
  tell({ t: 'say', text: 'Your last reading was ' });
  tell({ t: 'say', text: 'one thirty-one over eighty-two.' });
  line!.send(Buffer.alloc(24_000 * 2));
  await expect(
    page.getByText('Your last reading was one thirty-one over eighty-two.'),
  ).toBeVisible();
  await expect(page.getByText('Blood pressure 131/82')).toBeVisible();
  await expect(page.getByText('Speaking', { exact: true })).toBeVisible();
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();
  await check(page, 'companion-talking');
  tell({ t: 'turn' });
  tell({ t: 'say', text: 'Anything else?' });
  await expect(page.getByText('Anything else?', { exact: true })).toBeVisible();

  // §5: danger asks; "I am OK" is sent back.
  tell({ t: 'danger', seconds: 15 });
  await expect(page.getByRole('heading', { name: 'Do you need help?' })).toBeVisible();
  await check(page, 'companion-danger');
  await button('No, I am OK').click();
  await expect.poll(() => got).toContain('{"t":"ok"}');

  // FR-1933 (IMP-360): a family phone with Today open, whose live socket has died without a word.
  const deaf = await ctx.newPage();
  let deafSockets = 0;
  await deaf.routeWebSocket(/\/api\/live/, () => void deafSockets++);
  await deaf.clock.install();
  await deaf.goto('/');
  await expect(deaf.getByRole('link', { name: 'Companion', exact: true })).toBeVisible();
  await expect.poll(() => deafSockets).toBe(1);
  await deaf.waitForLoadState('networkidle');
  await page.bringToFront();

  // FR-1930, FR-1934: Get help is the real one. This chart has nobody to alert, and says so.
  await button('Get help').click();
  await button('Yes, tell them').click();
  await expect(page.getByText('Could not reach your family. Please call.')).toBeVisible();
  await check(page, 'companion-help');

  // FR-1933: no live news reaches that phone, and its next minute shows the call.
  await expect(deaf.getByText(/asked for help$/)).toHaveCount(0);
  await deaf.clock.fastForward(61_000);
  await expect(deaf.getByText(/asked for help$/)).toBeVisible();
  await deaf.close();

  // FR-1912: the microphone is off after the end, and it says it ended.
  await button('End the talk').click();
  await expect(page.getByText('Talk ended.')).toBeVisible();
  await expect(button('Talk again')).toBeVisible();
  const after = pieces;
  await page.waitForTimeout(500);
  expect(pieces).toBe(after);

  // FR-1933: the family sees it at the top of Today and one tap answers it.
  const other = await ctx.newPage();
  await other.goto('/');
  await expect(other.getByText(/asked for help$/)).toBeVisible();
  await check(other, 'companion-family');
  await other.getByRole('button', { name: 'I’m on it', exact: true }).click();
  await expect(other.getByText(/asked for help$/)).toHaveCount(0);
  await expect(page.getByText(/ is on it\.$/)).toBeVisible({ timeout: 20_000 });

  // Largest text and a small phone.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
  await check(page, 'companion-largest');

  await page.goto('/family');
  await button('Turn off Companion').click();
  await expect(page.getByRole('heading', { name: 'Companion: off', exact: true })).toBeVisible();
  await ctx.close();
});
