// 016 TG-1610, local only: the whole app inside one circle's object, next to the same app on D1.
// Never deployed: `measure.mjs` starts it on this computer with made-up data.
import { DurableObject } from 'cloudflare:workers';
import { app } from '../../src/worker';
import type { Env } from '../../src/worker/env';
import { circleDb, migrateCircleDb, type CircleMigration } from '../../src/worker/lib/circleDb';

export { CircleHub } from '../../src/worker';

type TrialEnv = Env & {
  /** So the script knows this is the Worker it started. */
  TRIAL_ID: string;
  CIRCLE: DurableObjectNamespace<CircleObject>;
};

export class CircleObject extends DurableObject<TrialEnv> {
  override async fetch(req: Request): Promise<Response> {
    if (new URL(req.url).pathname === '/trial/migrate') {
      const applied = migrateCircleDb(this.ctx.storage, (await req.json()) as CircleMigration[]);
      return Response.json({ applied: applied.length, bytes: this.ctx.storage.sql.databaseSize });
    }
    const ctx = {
      waitUntil: (p: Promise<unknown>) => this.ctx.waitUntil(p),
      passThroughOnException: () => {},
      props: {},
    } as unknown as ExecutionContext;
    return app.fetch(req, { ...this.env, DB: circleDb(this.ctx.storage) }, ctx);
  }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.hostname !== 'localhost') return new Response(null, { status: 404 });
    if (url.pathname === '/trial/ready') return new Response(env.TRIAL_ID);
    if (req.headers.get('X-Trial') === 'object')
      return env.CIRCLE.get(env.CIRCLE.idFromName('trial')).fetch(req);
    if (url.pathname === '/trial/migrate') {
      const list = (await req.json()) as CircleMigration[];
      await env.DB.batch(list.flatMap((m) => m.queries.map((q) => env.DB.prepare(q))));
      return Response.json({ applied: list.length });
    }
    return app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<TrialEnv>;
