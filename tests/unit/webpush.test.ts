import { describe, expect, it } from 'vitest';
import { b64url, encryptPayload, unb64url, vapidHeader } from '../../src/worker/lib/webpush';

const enc = new TextEncoder();

async function hmac(key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
const cat = (...p: Uint8Array[]) => {
  const out = new Uint8Array(new ArrayBuffer(p.reduce((n, x) => n + x.length, 0)));
  let o = 0;
  for (const x of p) {
    out.set(x, o);
    o += x.length;
  }
  return out;
};

/** What a browser does with an aes128gcm push (RFC 8291), written independently of the sender. */
async function decrypt(
  body: Uint8Array,
  ua: CryptoKeyPair,
  uaPublic: Uint8Array<ArrayBuffer>,
  auth: Uint8Array<ArrayBuffer>,
) {
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const ct = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey(
    'raw',
    asPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const ecdh = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256),
  );
  const ikm = await hmac(
    await hmac(auth, ecdh),
    cat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])),
  );
  const prk = await hmac(salt, ikm);
  const cek = (
    await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))
  ).slice(0, 16);
  const nonce = (
    await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))
  ).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct),
  );
  expect(plain[plain.length - 1]).toBe(2); // last-record delimiter
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe('CK-61 web push crypto (007)', () => {
  it('FR-602: payload decrypts with the browser’s keys', async () => {
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair;
    const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
    const msg = JSON.stringify({ title: 'Insulin 8:00 PM is due' });
    const body = await encryptPayload(enc.encode(msg), b64url(uaPublic), b64url(auth));
    expect(new DataView(body.buffer).getUint32(16)).toBe(4096);
    expect(await decrypt(body, ua, uaPublic, auth)).toBe(msg);
  });

  it('FR-602: VAPID header is a valid ES256 JWT for the push service origin', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const pub = b64url(await crypto.subtle.exportKey('raw', pair.publicKey));
    const d = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!;
    const now = Date.parse('2026-12-06T12:00:00Z');
    const h = await vapidHeader(
      'https://fcm.googleapis.com/fcm/send/abc',
      { publicKey: pub, privateKey: d, subject: 'mailto:a@b.c' },
      now,
    );
    const m = h.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
    expect(m[4]).toBe(pub);
    const claims = JSON.parse(new TextDecoder().decode(unb64url(m[2]!)));
    expect(claims).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now / 1000 + 43200,
      sub: 'mailto:a@b.c',
    });
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      unb64url(m[3]!),
      enc.encode(`${m[1]}.${m[2]}`),
    );
    expect(ok).toBe(true);
  });
});
