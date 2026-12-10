import { describe, expect, it } from 'vitest';
import { isPushService } from '../../src/shared/schemas';
import { setupCircle } from './helpers';

const keys = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};

describe('CK-615 push subscriptions only on browser push services (IMP-131)', () => {
  it('FR-615: the real push services pass; anything else is refused', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QGx',
      'https://wns2-by3p.notify.windows.com/w/?token=abc',
    ])
      expect(isPushService(ok), ok).toBe(true);
    for (const bad of [
      'https://localhost/x',
      'https://127.0.0.1/x',
      'https://[::1]/x',
      'https://evil.example/fcm.googleapis.com',
      'https://fcm.googleapis.com.evil.example/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'http://fcm.googleapis.com/x',
      'not a url',
    ])
      expect(isPushService(bad), bad).toBe(false);
  });

  it('FR-615: subscribe refuses another host; Turn off still removes any endpoint', async () => {
    const c = await setupCircle();
    const bad = await c.owner.req('POST', '/api/alerts/push/subscribe', {
      endpoint: 'https://10.0.0.1/hook',
      keys,
    });
    expect(bad.status).toBe(400);
    const good = await c.owner.req('POST', '/api/alerts/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ok',
      keys,
    });
    expect(good.status).toBe(201);
    const off = await c.owner.req('POST', '/api/alerts/push/unsubscribe', {
      endpoint: 'https://old.example/sub',
    });
    expect(off.status).toBe(200);
  });
});
