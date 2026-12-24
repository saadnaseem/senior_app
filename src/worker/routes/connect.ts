// 014 FR-1403 (D-034): the page an AI assistant sends the member to, to let it log as them.
// TG-1400 spike: a browser already signed in to the app only; connect codes come in TG-1405.
import { AuthorizationError, CimdFetchError } from '@cloudflare/workers-oauth-provider';
import { Hono } from 'hono';
import type { AgentProps } from '../mcp/server';
import { sessionAuth, type AppEnv } from '../lib/session';

export const connect = new Hono<AppEnv>();

// Without OAuth (no KV namespace bound) there is nothing to connect to.
connect.use('/oauth/*', async (c, next) => {
  if (!c.env.OAUTH_PROVIDER) return c.text('Not found', 404);
  await next();
});

const escape = (v: string) => v.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** DESIGN.md colours and sizes; a plain page, no app bundle. */
function page(title: string, body: string, status = 200, headers = new Headers()): Response {
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Referrer-Policy', 'no-referrer');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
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
    const client = escape(details.clientName || 'An assistant');
    const origin = details.clientDomain
      ? `Published by <strong>${escape(details.clientDomain)}</strong>.`
      : 'This app named itself; its name is not checked.';
    return page(
      `Let ${details.clientName || 'an assistant'} log`,
      `<h1>Let ${client} log for ${dad} as ${who}?</h1>
<p>It will be able to read ${dad}'s care chart and, later, record readings and doses as ${who}.
Every entry it makes says so, and can be undone.</p>
<p class="muted">${origin} Access goes to <strong>${escape(details.redirectHost)}</strong>.</p>
${details.redirectIsLoopback ? '<p class="warn">This sends access to an app on this computer. Continue only if you just started connecting from it.</p>' : ''}
<form method="post">
  <input type="hidden" name="handle" value="${escape(consent.handle)}">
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
    const form = await c.req.formData();
    const handle = String(form.get('handle') ?? '');
    if (form.get('decision') !== 'approve') {
      const denied = await oauth.denyConsent(c.req.raw, handle);
      denied.headers.set('Location', denied.redirectTo);
      return new Response(null, { status: 302, headers: denied.headers });
    }
    const auth = await sessionAuth(c);
    if (!auth) return page('Sign in first', '<h1>Sign in to the care chart first</h1>', 401);
    const approved = await oauth.approveConsent(c.req.raw, handle, { scope: ['log'] });
    const props: AgentProps = { memberId: auth.member.id, circleId: auth.circle.id };
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: auth.member.id,
      metadata: { member: auth.member.name },
      scope: ['log'],
      props,
    });
    approved.headers.set('Location', redirectTo);
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (err) {
    return failure(err);
  }
});
