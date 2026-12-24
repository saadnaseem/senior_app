import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { Talks } from './companion/talks';

/** 003 FR-221: a tab's own id, sent on its socket and on its writes, so its own echo is skipped. */
export const LIVE_ID_HEADER = 'X-Live-Id';
const LIVE_ID = /^[A-Za-z0-9-]{8,64}$/;
export function liveId(value: string | null | undefined): string | null {
  return value && LIVE_ID.test(value) ? value : null;
}

/**
 * One per care circle (D-017). Holds the open Today screens as hibernating WebSockets
 * and tells them "changed" after any write, so they refetch.
 */
export class CircleHub extends DurableObject<Env> {
  /** 019: the conversations of a circle, in an object of their own (`talksFor`). */
  private talks = new Talks(this.env);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/talks/')) return this.talks.fetch(req, url.pathname);
    if (url.pathname === '/notify') {
      const msg = JSON.stringify({ type: 'changed' });
      const origin = liveId(req.headers.get(LIVE_ID_HEADER));
      let sent = 0;
      for (const ws of this.ctx.getWebSockets()) {
        // FR-221: the phone that made the change already has it.
        if (origin && (ws.deserializeAttachment() as { id?: string } | null)?.id === origin)
          continue;
        try {
          ws.send(msg);
          sent++;
        } catch {
          // Closed socket: the runtime drops it.
        }
      }
      return Response.json({ sent });
    }
    if (req.headers.get('Upgrade') !== 'websocket')
      return new Response('Expected WebSocket', { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const id = liveId(url.searchParams.get('id'));
    if (id) server.serializeAttachment({ id });
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code, 'bye');
    } catch {
      // already closed
    }
  }
}

export function hubFor(env: Env, circleId: string) {
  return env.HUB.get(env.HUB.idFromName(circleId));
}

/** 019: same class, another name, so voices never slow the live updates down. */
export function talksFor(env: Env, circleId: string) {
  return env.HUB.get(env.HUB.idFromName(`talks:${circleId}`), { locationHint: 'wnam' });
}

/**
 * FR-208: tell every other open screen to refetch. Never blocks or fails a write:
 * FR-221 runs it after the response is sent, and skips the tab that made the change.
 */
interface WriteContext {
  env: Env;
  req: { header(name: string): string | undefined };
  executionCtx: { waitUntil(p: Promise<unknown>): void };
}

/** The same for news with no request behind it (019: an alarm the AI raised). */
export async function notifyHub(env: Env, circleId: string, origin: string | null = null) {
  try {
    await hubFor(env, circleId).fetch('https://hub/notify', {
      method: 'POST',
      headers: origin ? { [LIVE_ID_HEADER]: origin } : {},
    });
  } catch (err) {
    console.error(JSON.stringify({ event: 'notify_failed', message: (err as Error).message }));
  }
}

export function notify(c: WriteContext, circleId: string): void {
  const origin = liveId(c.req.header(LIVE_ID_HEADER));
  const sent = notifyHub(c.env, circleId, origin);
  try {
    c.executionCtx.waitUntil(sent);
  } catch {
    // No execution context (some tests): the promise still runs.
  }
}
