// 019: the conversations of one circle, held by its own Durable Object (lib/hub.ts `talksFor`).
import type { EndReason } from '../../../shared/companion';
import type { Env } from '../../env';
import { now, nowIso } from '../clock';
import { getCircle } from '../db';
import { notifyHub } from '../hub';
import { chartTool } from './chart';
import { raiseHelp } from './help';
import { Talk } from './talk';

const GOOGLE =
  'https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const CHECK_EVERY = 15; // seconds

/** Google's end of the conversation. The key goes in a header, so it is in no address or log. */
async function connect(env: Env): Promise<WebSocket> {
  const res = await fetch(env.COMPANION_VOICE_URL ?? GOOGLE, {
    headers: { Upgrade: 'websocket', 'x-goog-api-key': env.GEMINI_API_KEY! },
  });
  if (!res.webSocket) throw new Error(`voice refused: ${res.status}`);
  res.webSocket.accept();
  return res.webSocket;
}

export class Talks {
  private open = new Map<string, { talk: Talk; member: string }>();
  constructor(private env: Env) {}

  async fetch(req: Request, path: string): Promise<Response> {
    if (path === '/talks/news') {
      const news = await req.json<{
        stop?: true;
        answered?: string;
        helped?: { member: string; reached: boolean };
      }>();
      for (const { talk, member } of [...this.open.values()]) {
        if (news.stop) talk.end('off');
        if (news.answered) talk.answered(news.answered);
        if (news.helped?.member === member) talk.helped(news.helped.reached);
      }
      return Response.json({ open: this.open.size });
    }
    const member = req.headers.get('X-Member')!;
    const session = req.headers.get('X-Session')!;
    const { env } = this;
    const circle = await getCircle(env.DB);
    if (!circle) return new Response(null, { status: 404 });

    let google: WebSocket;
    try {
      google = await connect(env);
    } catch (err) {
      console.error(
        JSON.stringify({ event: 'companion_connect_failed', message: (err as Error).message }),
      );
      return new Response(null, { status: 502 });
    }
    const { 0: phone, 1: ours } = new WebSocketPair();
    ours.accept();
    ours.binaryType = 'arraybuffer';
    google.binaryType = 'arraybuffer';

    const id = crypto.randomUUID();
    const save = (seconds: number, ended: EndReason | null) =>
      env.DB.prepare('UPDATE companion_talk SET seconds = ?, ended = ? WHERE id = ?')
        .bind(seconds, ended, id)
        .run()
        .catch(() => {});
    await env.DB.prepare(
      'INSERT INTO companion_talk (id, circle_id, member_id, started_at) VALUES (?, ?, ?, ?)',
    )
      .bind(id, circle.id, member, nowIso())
      .run();

    const talk = new Talk(
      ours,
      google,
      {
        tool: (name) => chartTool(env.DB, circle, name, now().getTime()),
        alarm: async (source, reason) => {
          const { reached } = await raiseHelp(env, circle, member, source, reason);
          await notifyHub(env, circle.id);
          return reached;
        },
        ended: (why, seconds) => {
          clearInterval(beat);
          this.open.delete(id);
          void save(seconds, why);
        },
      },
      {
        name: circle.recipient_name,
        number: circle.emergency_number,
        first: new URL(req.url).searchParams.get('first') === '1',
      },
      () => now().getTime(),
    );
    this.open.set(id, { talk, member });

    // Google's messages are handled one at a time, in order.
    let line = Promise.resolve();
    google.addEventListener('message', (e) => {
      const text = typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data);
      line = line
        .then(() => talk.fromGoogle(text))
        .catch((err: Error) => {
          console.error(JSON.stringify({ event: 'companion_failed', message: err.message }));
          talk.end('failed');
        });
    });
    google.addEventListener('close', (e) => {
      if (this.open.has(id) && e.code !== 1000)
        console.error(JSON.stringify({ event: 'companion_dropped', code: e.code }));
      talk.end('dropped');
    });
    google.addEventListener('error', () => talk.end('dropped'));
    ours.addEventListener('message', (e) => talk.fromPhone(e.data as string | ArrayBuffer));
    ours.addEventListener('close', () => talk.end('left'));
    ours.addEventListener('error', () => talk.end('left'));

    let n = 0;
    const beat = setInterval(() => {
      talk.tick();
      if (++n % CHECK_EVERY) return;
      void save(talk.seconds, null);
      // FR-1901: a phone signed out, a member removed or Companion turned off ends it here too.
      void env.DB.prepare(
        `SELECT 1 FROM session s JOIN member m ON m.id = s.member_id JOIN circle c ON c.id = m.circle_id
         WHERE s.id_hash = ? AND s.revoked_at IS NULL AND m.removed_at IS NULL AND c.companion_enabled = 1`,
      )
        .bind(session)
        .first()
        .then((ok) => ok || talk.end('off'))
        .catch(() => {});
    }, 1000);
    return new Response(null, { status: 101, webSocket: phone });
  }
}
