// 014 (D-034, D-035): everything that goes through the OAuth library, kept apart from the chart.
import { OAuthError, OAuthProvider } from '@cloudflare/workers-oauth-provider';
import type { Env } from '../env';
import { countRegistration, liveConnection, type AgentProps } from '../lib/agents';
import { mcpHandler } from './server';

const DAY_S = 86_400;
const REGISTER = '/oauth/register';
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

type Handler = (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;

/** FR-1435: 014's own addresses. Everything else never touches the OAuth library. */
export const isAgentPath = (path: string) =>
  /^\/(mcp(\/|$)|oauth(\/|$)|\.well-known\/oauth-|api\/agents(\/|$))/.test(path);

/** One provider per address the app is served at (the resource URL must match). */
const providers = new Map<string, OAuthProvider<Env>>();
function providerFor(url: URL, app: Handler): OAuthProvider<Env> {
  // The library refuses a plain-http address other than this computer's.
  const origin = LOOPBACK.has(url.hostname) ? url.origin : `https://${url.host}`;
  let p = providers.get(origin);
  if (!p) {
    p = new OAuthProvider<Env>({
      apiRoute: '/mcp',
      apiHandler: mcpHandler,
      defaultHandler: { fetch: app as ExportedHandlerFetchHandler<Env> },
      authorizeEndpoint: '/oauth/authorize',
      tokenEndpoint: '/oauth/token',
      clientRegistrationEndpoint: REGISTER,
      scopesSupported: ['log'],
      accessTokenTTL: 3600, // FR-1404
      // FR-1404: 90 days from last use. The first is the library's 30 days unless it is set too.
      refreshTokenTTL: 90 * DAY_S,
      refreshTokenIdleTTL: 90 * DAY_S,
      // FR-1405: a dead connection gets no new token; the library then deletes its grant.
      tokenExchangeCallback: async ({ props, env }) => {
        if (!(await liveConnection(env.DB, props as Partial<AgentProps>)))
          throw new OAuthError('invalid_grant', { description: 'Connect the assistant again.' });
      },
      resourceMetadata: {
        resource: `${origin}/mcp`,
        authorization_servers: [origin],
        bearer_methods_supported: ['header'],
        resource_name: "Dad's care chart",
      },
    });
    providers.set(origin, p);
  }
  return p;
}

/** A request for one of 014's addresses. `app` serves the connect page and /api/agents. */
export async function agentFetch(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  app: Handler,
): Promise<Response> {
  if (!env.OAUTH_KV)
    return Response.json(
      { error: { code: 'not_found', message: 'Not found.' } },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  const url = new URL(request.url);
  if (url.pathname === REGISTER && request.method === 'POST') {
    const wait = await countRegistration(
      env.DB,
      request.headers.get('CF-Connecting-IP') ?? 'unknown',
    );
    if (wait !== null)
      return Response.json(
        {
          error: 'temporarily_unavailable',
          error_description: `Too many assistants tried to connect. Try again in ${wait} seconds.`,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(wait),
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
          },
        },
      );
  }
  return providerFor(url, app).fetch(request, env, ctx);
}
