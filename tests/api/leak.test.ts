import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PIN, Phone, enterPin, joinAs, setupCircle } from './helpers';

describe('CK-11 NFR-003: the PIN never leaves the server', () => {
  const logs: string[] = [];
  beforeEach(() => {
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(' '));
      });
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
    logs.length = 0;
  });

  it('NFR-003: no response body or log line contains the PIN, its hash or its salt', async () => {
    const { owner, token, ownerId } = await setupCircle();
    const row = await env.DB.prepare('SELECT pin_hash, pin_salt FROM circle').first<{
      pin_hash: string;
      pin_salt: string;
    }>();
    const p = new Phone('203.0.113.60');
    const bodies = [
      (await new Phone().req('POST', '/api/invite/lookup', { token: token })).text,
      (await enterPin(p, token, '000000')).text,
      (await enterPin(p, token)).text,
      (await joinAs(new Phone('203.0.113.61'), token, { memberId: ownerId })).text,
      (await owner.req('GET', '/api/me')).text,
      (await owner.req('GET', '/api/members')).text,
      (await owner.req('GET', '/api/circle/invite')).text,
      (await owner.req('POST', '/api/circle/pin', { newPin: '135790' })).text,
      (await owner.req('POST', '/api/setup', { setupCode: 'x', pin: PIN })).text,
    ];
    const everything = [...bodies, ...logs].join('\n');
    for (const secret of [PIN, '135790', row!.pin_hash, row!.pin_salt]) {
      expect(everything).not.toContain(secret);
    }
  });

  it('NFR-003: the database stores no raw session id', async () => {
    const { owner } = await setupCircle();
    const raw = decodeURIComponent(owner.cookies.get('cc_session')!).split('.')[0]!;
    const rows = await env.DB.prepare('SELECT id_hash FROM session').all<{ id_hash: string }>();
    expect(rows.results.map((r) => r.id_hash)).not.toContain(raw);
  });
});
