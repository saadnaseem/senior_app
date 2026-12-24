// 014 (D-034): the MCP server an AI assistant talks to. TG-1400 spike: one read-only tool.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { agentDay, agentDaySummary } from '../../shared/agent';
import { addDays, careDate } from '../../shared/tz';
import type { Env } from '../env';
import { now } from '../lib/clock';
import { getCircle, type CircleRow, type MemberRow } from '../lib/db';
import { dosesFor } from '../lib/today';
import { dayMeasurements } from '../routes/measurements';

/** What the connect page stored with the grant (completeAuthorization props). */
export interface AgentProps {
  memberId: string;
  circleId: string;
}

/** D-018: today and the 30 days before. */
const READ_DAYS = 30;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toolError(text: string) {
  return { isError: true, content: [{ type: 'text' as const, text }] };
}

/** 014 FR-1405: the member must still be in the family on every call. */
async function whoIs(env: Env, props: AgentProps) {
  const [member, circle] = await Promise.all([
    env.DB.prepare('SELECT * FROM member WHERE id = ? AND removed_at IS NULL')
      .bind(props.memberId)
      .first<MemberRow>(),
    getCircle(env.DB),
  ]);
  if (!member || !circle || circle.id !== props.circleId || member.circle_id !== circle.id)
    return null;
  return { member, circle };
}

function buildServer(env: Env, circle: CircleRow) {
  const server = new McpServer({ name: "Dad's care chart", version: '0.1.0' });

  server.registerTool(
    'get_day',
    {
      title: 'Read a day of the care chart',
      description: [
        `Reads ${circle.recipient_name}'s care chart for one day: each scheduled dose (name, dose,`,
        'time, whether it is given, skipped, due, overdue or later, and who marked it), the BP and',
        'urine readings with the day total, and other tracked items.',
        `All times are ${circle.recipient_name}'s local time in ${circle.time_zone}, which may differ`,
        "from the user's own time zone. localTimeNow is the time there now.",
        `date is YYYY-MM-DD in that time zone; leave it out for today. Only today and the`,
        `${READ_DAYS} days before can be read.`,
      ].join(' '),
      inputSchema: { date: z.string().optional().describe('YYYY-MM-DD; leave out for today') },
      annotations: { readOnlyHint: true },
    },
    async ({ date }) => {
      const t = now().getTime();
      const today = careDate(t, circle.time_zone);
      const day = date ?? today;
      if (!DATE_RE.test(day) || day > today || day < addDays(today, -READ_DAYS)) {
        return toolError(
          `Pick a date from ${addDays(today, -READ_DAYS)} to ${today} (YYYY-MM-DD, ${circle.time_zone}).`,
        );
      }
      const [doses, readings] = await Promise.all([
        dosesFor(env.DB, circle, day, t),
        dayMeasurements(env.DB, circle, day, t),
      ]);
      const result = agentDay({
        recipient: circle.recipient_name,
        zone: circle.time_zone,
        date: day,
        now: t,
        doses,
        bp: readings.bp,
        urine: readings.urine,
        urineTotalMl: readings.urineTotalMl,
        logs: readings.logs,
      });
      return {
        content: [{ type: 'text' as const, text: agentDaySummary(result) }],
        structuredContent: result as unknown as Record<string, unknown>,
      };
    },
  );

  return server;
}

/** The OAuth provider's apiHandler for /mcp: the token is already checked; ctx.props says who. */
export const mcpHandler = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const props = (ctx as ExecutionContext & { props?: AgentProps }).props;
    const who = props ? await whoIs(env, props) : null;
    if (!who) {
      return Response.json(
        { error: { code: 'not_signed_in', message: 'Connect the assistant again.' } },
        { status: 401 },
      );
    }
    // Stateless: a new server and transport per request, answers as plain JSON.
    const server = buildServer(env, who.circle);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    const res = await transport.handleRequest(request);
    ctx.waitUntil(server.close());
    return res;
  },
};
