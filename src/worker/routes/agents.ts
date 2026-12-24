// 014 FR-1401, FR-1405: the "AI assistants can log" switch and the connected assistants.
import { Hono } from 'hono';
import { agentSettingBody, type AgentSettings } from '../../shared/agent';
import { disconnect, listConnections } from '../lib/agents';
import type { CircleRow, MemberRow } from '../lib/db';
import { AppError, readBody } from '../lib/http';
import { requireAdmin, requireSession, type AppEnv } from '../lib/session';

export const agents = new Hono<AppEnv>();
agents.use('*', requireSession);

async function settings(
  db: D1Database,
  circle: CircleRow,
  member: MemberRow,
): Promise<AgentSettings> {
  return {
    enabled: circle.agents_enabled === 1,
    connections: await listConnections(db, circle, member),
  };
}

agents.get('/', async (c) => c.json(await settings(c.env.DB, c.get('circle'), c.get('member'))));

agents.post('/setting', requireAdmin, async (c) => {
  const { enabled } = await readBody(c, agentSettingBody);
  await c.env.DB.prepare('UPDATE circle SET agents_enabled = ? WHERE id = ?')
    .bind(enabled ? 1 : 0, c.get('circle').id)
    .run();
  return c.json({ enabled });
});

agents.delete('/:id', async (c) => {
  if (!(await disconnect(c.env, c.get('circle'), c.get('member'), c.req.param('id'))))
    throw new AppError('agent_gone');
  return c.json({ ok: true });
});
