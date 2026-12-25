// 014 FR-1403 (D-034): the page an AI assistant sends the member to, to let it log as them.
// TG-1400 spike: a browser already signed in to the app only; connect codes come in TG-1405.
import { AuthorizationError, CimdFetchError } from '@cloudflare/workers-oauth-provider';
import { Hono } from 'hono';
import { ERRORS } from '../../shared/errors';
import { addConnection, type AgentProps } from '../lib/agents';
import { randomToken } from '../lib/crypto';
import { getCircle } from '../lib/db';
import { sessionAuth, type AppEnv } from '../lib/session';

export const connect = new Hono<AppEnv>();

const notFound = () =>
  Response.json({ error: { code: 'not_found', message: 'Not found.' } }, { status: 404 });

// FR-1435: without OAuth (no KV namespace bound) there is nothing to connect to.
connect.use('/oauth/*', async (c, next) => {
  if (!c.env.OAUTH_PROVIDER) return notFound();
  await next();
});

const escape = (v: string) => v.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** FR-1401: the page's words while the setting is off, or null when it is on. */
async function turnedOff(db: D1Database): Promise<Response | null> {
  const circle = await getCircle(db);
  if (circle?.agents_enabled === 1) return null;
  return page(
    'AI assistants are off',
    `<h1>${escape(ERRORS.agents_off[1])}</h1>
<p>An admin can turn them on in the care chart: Family, then AI assistants.</p>`,
    403,
  );
}

/** DESIGN.md colours and sizes; a plain page, no app bundle. */
function page(title: string, body: string, status = 200, headers = new Headers()): Response {
  // FR-1403 (IMP-282): no script, no framing, only this page's own style. There is no form-action:
  // Chrome holds the redirect after Allow to it too, and that goes to the assistant's address.
  const nonce = randomToken(16);
  headers.set(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
  );
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Referrer-Policy', 'no-referrer');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style nonce="${nonce}">
  body { margin: 0; background: #EEF3F9; color: #14201B; font: 18px/1.5 system-ui, sans-serif; }
  main { max-width: 32rem; margin: 2rem auto; padding: 1.5rem; background: #FFFFFF;
         border: 1px solid #C9D6E6; border-radius: 12px; }
  h1 { font-size: 1.5rem; line-height: 1.25; margin: 0 0 1rem; }
  p { margin: 0 0 1rem; } .muted { color: #4A5868; }
  .warn { background: #FFE9B0; color: #7A4E00; padding: .75rem; border-radius: 8px; }
  .row { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 1.5rem; }
  button, a.button { min-height: 48px; min-width: 112px; padding: 0 1.25rem; font: inherit;
         border-radius: 8px; border: 2px solid #1D4E89; cursor: pointer; display: inline-flex;
         align-items: center; justify-content: center; text-decoration: none; }
  .primary { background: #1D4E89; color: #FFFFFF; } .secondary { background: #FFFFFF; color: #1D4E89; }
  :focus-visible { outline: 3px solid #1D4E89; outline-offset: 2px; }
  @media (prefers-color-scheme: dark) {
    body { background: #0F1620; color: #EEF2F7; } main { background: #17212E; border-color: #334256; }
    .muted { color: #A9B6C6; } .secondary { background: #17212E; color: #9CC4F2; border-color: #2A65A8; }
    .primary { background: #2A65A8; border-color: #2A65A8; }
  }
</style></head><body><main>${body}</main></body></html>`;
  return new Response(html, { status, headers });
}

/** The name a client gave itself, short enough for a row in the app; it is not checked. */
const clientName = (name: string | undefined) =>
  [...(name ?? '').replace(/\s+/g, ' ').trim()].slice(0, 60).join('') || 'An assistant';

function failure(err: unknown): Response {
  if (err instanceof AuthorizationError && err.redirectTo) {
    return Response.redirect(err.redirectTo, 302);
  }
  if (err instanceof AuthorizationError || err instanceof CimdFetchError) {
    const why =
      err instanceof AuthorizationError ? err.description : 'This app could not be verified.';
    return page(
      'Could not connect',
      `<h1>Could not connect</h1><p>${escape(why)}</p><p class="muted">Start connecting again from the assistant.</p>`,
      400,
    );
  }
  throw err;
}

connect.get('/oauth/authorize', async (c) => {
  try {
    const off = await turnedOff(c.env.DB);
    if (off) return off;
    const oauth = c.env.OAUTH_PROVIDER!;
    const request = await oauth.parseAuthRequest(c.req.raw);
    const auth = await sessionAuth(c);
    if (!auth) {
      return page(
        'Sign in first',
        `<h1>Sign in to the care chart first</h1>
<p>Open the care chart in this browser and sign in, then start connecting again from the assistant.</p>
<div class="row"><a class="button primary" href="/" target="_blank" rel="noopener">Open the care chart</a></div>`,
      );
    }
    const details = await oauth.describeConsent(request);
    const consent = await oauth.beginConsent(request);
    const who = escape(auth.member.name);
    const dad = escape(auth.circle.recipient_name);
    const client = escape(clientName(details.clientName));
    const origin = details.clientDomain
      ? `Published by <strong>${escape(details.clientDomain)}</strong>.`
      : 'This app named itself; its name is not checked.';
    return page(
      `Let ${clientName(details.clientName)} log`,
      `<h1>Let ${client} log for ${dad} as ${who}?</h1>
<p>It will be able to read ${dad}'s care chart and, later, record readings and doses as ${who}.
Every entry it makes says so, and can be undone.</p>
<p class="muted">${origin} Access goes to <strong>${escape(details.redirectHost)}</strong>.</p>
${details.redirectIsLoopback ? '<p class="warn">This sends access to an app on this computer. Continue only if you just started connecting from it.</p>' : ''}
<form method="post">
  <input type="hidden" name="handle" value="${escape(consent.handle)}">
  <input type="hidden" name="as" value="${escape(auth.member.id)}">
  <div class="row">
    <button class="secondary" name="decision" value="deny" autofocus>Cancel</button>
    <button class="primary" name="decision" value="approve">Allow</button>
  </div>
</form>`,
      200,
      consent.headers,
    );
  } catch (err) {
    return failure(err);
  }
});

connect.post('/oauth/authorize', async (c) => {
  try {
    const oauth = c.env.OAUTH_PROVIDER!;
    // IMP-350: a body that is not a form is a bad request, not a server fault.
    const form = await c.req.formData().catch(() => null);
    if (!form)
      return page(
        'Could not connect',
        '<h1>Could not connect</h1><p class="muted">Start connecting again from the assistant.</p>',
        400,
      );
    const handle = String(form.get('handle') ?? '');
    if (form.get('decision') !== 'approve') {
      const denied = await oauth.denyConsent(c.req.raw, handle);
      denied.headers.set('Location', denied.redirectTo);
      return new Response(null, { status: 302, headers: denied.headers });
    }
    const off = await turnedOff(c.env.DB);
    if (off) return off;
    const auth = await sessionAuth(c);
    if (!auth) return page('Sign in first', '<h1>Sign in to the care chart first</h1>', 401);
    // FR-1403: the page asked about one member; it must not connect another.
    if (form.get('as') !== auth.member.id)
      return page(
        'Could not connect',
        `<h1>Could not connect</h1><p>This browser is now signed in as ${escape(auth.member.name)}.</p>
<p class="muted">Start connecting again from the assistant.</p>`,
        409,
      );
    const approved = await oauth.approveConsent(c.req.raw, handle, { scope: ['log'] });
    const client = await oauth.lookupClient(approved.request.clientId);
    const id = crypto.randomUUID();
    const props: AgentProps = {
      connectionId: id,
      memberId: auth.member.id,
      circleId: auth.circle.id,
    };
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: auth.member.id,
      metadata: { connection: id }, // how Disconnect finds this grant
      scope: ['log'],
      props,
    });
    // After the grant and before the client has its code: without this row no token works.
    await addConnection(c.env.DB, {
      id,
      clientId: approved.request.clientId,
      clientName: clientName(client?.clientName),
      member: auth.member,
      circle: auth.circle,
    });
    approved.headers.set('Location', redirectTo);
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (err) {
    return failure(err);
  }
});

// Anything else under /oauth/ is not the app's page.
connect.all('/oauth/*', () => notFound());
