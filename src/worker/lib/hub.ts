import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';

/**
 * One per care circle (D-017). Holds the open Today screens as hibernating WebSockets
 * and tells them "changed" after any write, so they refetch.
 */
export class CircleHub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(req: Request): Promise<Response> {
    if (new URL(req.url).pathname === '/notify') {
      const msg = JSON.stringify({ type: 'changed' });
      let sent = 0;
      for (const ws of this.ctx.getWebSockets()) {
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

/** FR-208: tell every open screen to refetch. Never blocks or fails a write. */
export async function notify(env: Env, circleId: string): Promise<void> {
  try {
    await hubFor(env, circleId).fetch('https://hub/notify', { method: 'POST' });
  } catch (err) {
    console.error(JSON.stringify({ event: 'notify_failed', message: (err as Error).message }));
  }
}
