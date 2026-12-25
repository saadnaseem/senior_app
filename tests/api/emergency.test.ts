// 015-emergency (D-041): CK-1501 to CK-1504.
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import type { ExportBody } from '../../src/shared/export';
import { exportFiles } from '../../src/shared/export';
import { Phone, freezeClock, joinAs, setupCircle } from './helpers';

const INFO = {
  dob: '3 March 1948',
  allergies: 'Penicillin (rash)',
  conditions: 'Type 2 diabetes; high blood pressure',
  notes: 'Prefers Aga Khan Hospital.',
  contacts: [{ name: 'Dr Rahman', role: 'GP', phone: '+92 21 3486 1234' }],
};

async function circle() {
  freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  return setupCircle();
}

describe('CK-1501 emergency info: read and save', () => {
  it('FR-1502/FR-1503: never saved → empty info, version 0, medicines from the schedule', async () => {
    const { owner } = await circle();
    await owner.req('POST', '/api/schedule', {
      kind: 'insulin',
      name: 'Insulin',
      doseText: '10 units',
      times: ['08:00', '20:00'],
    });
    await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP check', times: ['09:00'] });
    await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      asNeeded: { gapHours: 6, maxPerDay: null },
      name: 'Paracetamol',
      times: [],
    });
    await owner.req('POST', '/api/schedule', { kind: 'custom', name: 'Water', times: [] });
    const r = await owner.req('GET', '/api/emergency');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      version: 0,
      info: { dob: '', allergies: '', conditions: '', notes: '', contacts: [] },
      updatedBy: null,
      history: [],
    });
    expect(r.body.medicines).toEqual([
      {
        name: 'Insulin',
        kind: 'insulin',
        doseText: '10 units',
        times: ['08:00', '20:00'],
        asNeeded: null,
      },
      {
        name: 'Paracetamol',
        kind: 'medicine',
        doseText: null,
        times: [],
        asNeeded: { gapHours: 6, maxPerDay: null },
      },
    ]);
  });

  it('FR-1505: any member saves; versions kept; history says who and what changed', async () => {
    const { owner, token } = await circle();
    const mom = new Phone('203.0.113.9');
    await joinAs(mom, token, { newName: 'Mom' });
    const a = await mom.req('PUT', '/api/emergency', { version: 0, info: INFO });
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ version: 1, updatedBy: 'Mom', info: INFO });
    const b = await owner.req('PUT', '/api/emergency', {
      version: 1,
      info: { ...INFO, allergies: 'Penicillin (rash), sulfa' },
    });
    expect(b.body.version).toBe(2);
    expect(b.body.history.map((h: { by: string; parts: string[] }) => [h.by, h.parts])).toEqual([
      ['Omar', ['allergies']],
      ['Mom', ['allergies', 'conditions', 'contacts', 'date of birth', 'notes']],
    ]);
    const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM emergency_info').first();
    expect(rows).toEqual({ n: 2 });
  });

  it('FR-1505: a save with no change (spaces only) makes no new version', async () => {
    const { owner } = await circle();
    await owner.req('PUT', '/api/emergency', { version: 0, info: INFO });
    const r = await owner.req('PUT', '/api/emergency', {
      version: 1,
      info: { ...INFO, allergies: `  ${INFO.allergies} ` },
    });
    expect(r.body.version).toBe(1);
  });
});

describe('CK-1502 conflicts and limits', () => {
  it('FR-1506: two phones save from the same version; the second is refused with the name', async () => {
    const { owner, token } = await circle();
    const mom = new Phone('203.0.113.9');
    await joinAs(mom, token, { newName: 'Mom' });
    await mom.req('PUT', '/api/emergency', { version: 0, info: INFO });
    const r = await owner.req('PUT', '/api/emergency', { version: 0, info: INFO });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({
      code: 'emergency_conflict',
      message: 'Mom changed it just now. Your changes were not saved.',
      latest: { version: 1 },
    });
  });

  it('FR-1507 FR-1504: limits name the field; a contact needs a name and a phone, 8 at most', async () => {
    const { owner } = await circle();
    const bad = async (info: object) =>
      (await owner.req('PUT', '/api/emergency', { version: 0, info: { ...INFO, ...info } })).body
        .error;
    expect(await bad({ allergies: 'a'.repeat(501) })).toMatchObject({ fields: ['allergies'] });
    expect(await bad({ dob: 'x'.repeat(41) })).toMatchObject({ fields: ['dob'] });
    expect(await bad({ contacts: [{ name: 'Ali', role: '', phone: 'call him' }] })).toMatchObject({
      fields: ['contacts.0.phone'],
    });
    expect(await bad({ contacts: [{ name: ' ', role: '', phone: '911' }] })).toMatchObject({
      fields: ['contacts.0.name'],
    });
    const nine = Array.from({ length: 9 }, () => ({ name: 'A', role: '', phone: '911' }));
    expect(await bad({ contacts: nine })).toMatchObject({ fields: ['contacts'] });
    const ok = await owner.req('PUT', '/api/emergency', {
      version: 0,
      info: { ...INFO, contacts: [{ name: 'Rescue', role: '', phone: '1122' }] },
    });
    expect(ok.status).toBe(200);
  });
});

describe('CK-1503 privacy and export', () => {
  it('NFR-1501: needs a session', async () => {
    await circle();
    const stranger = new Phone('198.51.100.7');
    expect((await stranger.req('GET', '/api/emergency')).status).toBe(401);
    expect((await stranger.req('PUT', '/api/emergency', { version: 0, info: INFO })).status).toBe(
      401,
    );
  });

  it('FR-1509: data.json keeps every version; emergency.csv has the latest', async () => {
    const { owner } = await circle();
    await owner.req('PUT', '/api/emergency', { version: 0, info: INFO });
    await owner.req('PUT', '/api/emergency', {
      version: 1,
      info: { ...INFO, allergies: 'None known' },
    });
    const body = (await owner.req('GET', '/api/export')).body as unknown as ExportBody;
    expect(body.emergency).toHaveLength(2);
    const csv = exportFiles(body).find((f) => f.name === 'emergency.csv')!.text;
    expect(csv).toContain('allergies,None known');
    expect(csv).toContain('contact_1,Dr Rahman · GP · +92 21 3486 1234');
  });
});
