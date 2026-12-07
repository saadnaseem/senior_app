const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** URL-safe random token; 16 bytes = 128 bits (NFR-002). */
export function randomToken(bytes = 16): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function newSalt(): string {
  return randomToken(16);
}

export async function sha256Hex(value: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
}

// D-012: 10k iterations (~3 ms) keeps a PIN check inside the free plan's 10 ms CPU limit;
// 100k measured ~26 ms. A 6-digit PIN is brute-forceable offline at either count.
const PBKDF2_ITERATIONS = 10_000;

export async function hashPin(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return hex(bits);
}

export function timingSafeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < Math.max(ab.length, bb.length); i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

export async function verifyPin(pin: string, salt: string, hash: string): Promise<boolean> {
  return timingSafeEqual(await hashPin(pin, salt), hash);
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

/** Short-lived proof that the PIN was entered for this invite link. */
export async function signTicket(
  secret: string,
  inviteToken: string,
  expiresAtMs: number,
): Promise<string> {
  return `${expiresAtMs}.${await hmacHex(secret, `join:${inviteToken}:${expiresAtMs}`)}`;
}

export async function verifyTicket(
  secret: string,
  inviteToken: string,
  ticket: string,
  nowMs: number,
): Promise<boolean> {
  const [exp, sig] = ticket.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  const expected = await hmacHex(secret, `join:${inviteToken}:${exp}`);
  return timingSafeEqual(sig, expected) && nowMs <= Number(exp);
}
