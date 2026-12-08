import { networkOf } from '../../src/worker/lib/lockout';
import { describe, expect, it } from 'vitest';
import {
  hashPin,
  newSalt,
  randomToken,
  sha256Hex,
  signTicket,
  verifyPin,
  verifyTicket,
} from '../../src/worker/lib/crypto';

describe('NFR-002 / FR-004: invite token strength', () => {
  it('NFR-002: tokens carry at least 128 bits and are URL-safe', () => {
    const t = randomToken(24);
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    // 6 bits per base64url character
    expect(t.length * 6).toBeGreaterThanOrEqual(128);
  });

  it('NFR-002: tokens do not repeat', () => {
    const seen = new Set(Array.from({ length: 200 }, () => randomToken(24)));
    expect(seen.size).toBe(200);
  });
});

describe('NFR-003: PIN is stored only as a salted hash', () => {
  it('NFR-003: hash verifies the right PIN and rejects a wrong one', async () => {
    const salt = newSalt();
    const hash = await hashPin('482915', salt);
    expect(await verifyPin('482915', salt, hash)).toBe(true);
    expect(await verifyPin('482916', salt, hash)).toBe(false);
  });

  it('NFR-003: same PIN with different salts gives different hashes, neither containing the PIN', async () => {
    const a = await hashPin('482915', newSalt());
    const b = await hashPin('482915', newSalt());
    expect(a).not.toBe(b);
    expect(a).not.toContain('482915');
  });
});

describe('join ticket', () => {
  const secret = 'test-secret';
  it('verifies before expiry and rejects after', async () => {
    const t = await signTicket(secret, 'invite-abc', 1_000_000);
    expect(await verifyTicket(secret, 'invite-abc', t, 999_999)).toBe(true);
    expect(await verifyTicket(secret, 'invite-abc', t, 1_000_001)).toBe(false);
  });

  it('is bound to the invite token, so a new link voids it', async () => {
    const t = await signTicket(secret, 'invite-abc', 1_000_000);
    expect(await verifyTicket(secret, 'invite-xyz', t, 0)).toBe(false);
  });

  it('rejects tampering', async () => {
    const t = await signTicket(secret, 'invite-abc', 1_000_000);
    expect(await verifyTicket(secret, 'invite-abc', t.replace('1000000', '9999999'), 0)).toBe(
      false,
    );
  });

  it('sha256Hex is stable', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('FR-026 network key', () => {
  it('FR-026: IPv4 per address, IPv6 per /64', () => {
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7');
    expect(networkOf('2001:db8:1:2::5')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:0DB8:0001:0002:ffff:0:0:9')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
  });
});
