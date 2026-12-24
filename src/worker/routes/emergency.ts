// 015-emergency (D-041): the family's emergency info, versioned, plus the medicines read live
// from the schedule.
import { Hono } from 'hono';
import { versionAt } from '../../shared/schedule';
import type { EmergencyInfo } from '../../shared/emergency';
import { emergencyBody, emergencyInfo } from '../../shared/schemas';
import type { EmergencyBody } from '../../shared/types';
import { now, nowIso } from '../lib/clock';
import { isUniqueViolation } from '../lib/db';
import { AppError } from '../lib/http';
import { notify } from '../lib/hub';
import { requireSession, type AppEnv } from '../lib/session';
import { loadItems } from '../lib/today';

export const emergency = new Hono<AppEnv>();
emergency.use('*', requireSession); // NFR-1501

export const EMPTY_INFO: EmergencyInfo = {
  dob: '',
  allergies: '',
  conditions: '',
  notes: '',
  contacts: [],
};

/** Trimmed, so a save with only spaces changed is no change. */
function tidy(info: EmergencyInfo): EmergencyInfo {
  const t = (s: string) => s.normalize('NFC').trim();
  return {
    dob: t(info.dob),
    allergies: t(info.allergies),
    conditions: t(info.conditions),
    notes: t(info.notes),
    contacts: info.contacts.map((c) => ({ name: t(c.name), role: t(c.role), phone: t(c.phone) })),
  };
}

const PARTS: [keyof EmergencyInfo, string][] = [
  ['allergies', 'allergies'],
  ['conditions', 'conditions'],
  ['contacts', 'contacts'],
  ['dob', 'date of birth'],
  ['notes', 'notes'],
];

/** FR-1505: which parts a save changed, in words. */
export function changedParts(prev: EmergencyInfo | null, next: EmergencyInfo): string[] {
  const p = prev ?? EMPTY_INFO;
  return PARTS.filter(([k]) => JSON.stringify(p[k]) !== JSON.stringify(next[k])).map(([, w]) => w);
}

async function body(db: D1Database, circle: { id: string; time_zone: string }) {
  const [rows, items] = await Promise.all([
    db
      .prepare(
        `SELECT e.version, e.data, e.saved_at, m.name AS saved_by
         FROM emergency_info e JOIN member m ON m.id = e.saved_by
         WHERE e.circle_id = ? ORDER BY e.version DESC LIMIT 21`,
      )
      .bind(circle.id)
      .all<{ version: number; data: string; saved_at: string; saved_by: string }>(),
    loadItems(db, circle.id),
  ]);
  const saved = rows.results.map((r) => ({ ...r, info: JSON.parse(r.data) as EmergencyInfo }));
  const latest = saved[0];
  const t = now().getTime();
  // FR-1503: medicines and insulin in force right now, as the schedule has them.
  const medicines: EmergencyBody['medicines'] = [];
  for (const item of items) {
    if (item.kind !== 'medicine' && item.kind !== 'insulin') continue;
    const v = versionAt(item.versions, t);
    if (!v) continue;
    medicines.push({
      name: v.name,
      kind: item.kind,
      doseText: v.doseText,
      times: v.times,
      asNeeded: v.asNeeded ?? null,
    });
  }
  const out: EmergencyBody = {
    version: latest?.version ?? 0,
    info: latest?.info ?? EMPTY_INFO,
    updatedAt: latest?.saved_at ?? null,
    updatedBy: latest?.saved_by ?? null,
    medicines,
    history: saved.slice(0, 20).map((r, i) => ({
      at: r.saved_at,
      by: r.saved_by,
      parts: changedParts(saved[i + 1]?.info ?? null, r.info),
    })),
  };
  return out;
}

emergency.get('/', async (c) => c.json(await body(c.env.DB, c.get('circle'))));

// FR-1505, FR-1506, FR-1507
emergency.put('/', async (c) => {
  const circle = c.get('circle');
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError('invalid_input', { fields: [] });
  }
  const top = emergencyBody.safeParse(raw);
  if (!top.success) {
    // Name the field: "allergies", or "contacts.2.phone".
    const fields = [
      ...new Set(
        top.error.issues.map((i) => (i.path[0] === 'info' ? i.path.slice(1) : i.path).join('.')),
      ),
    ];
    throw new AppError('invalid_input', { fields });
  }
  const info = tidy(emergencyInfo.parse(top.data.info));
  const current = await body(c.env.DB, circle);
  if (top.data.version !== current.version) {
    throw new AppError(
      'emergency_conflict',
      { latest: current },
      `${current.updatedBy ?? 'Someone'} changed it just now. Your changes were not saved.`,
    );
  }
  if (changedParts(current.version ? current.info : null, info).length === 0) {
    return c.json(current);
  }
  try {
    await c.env.DB.prepare(
      'INSERT INTO emergency_info (circle_id, version, data, saved_at, saved_by) VALUES (?, ?, ?, ?, ?)',
    )
      .bind(circle.id, current.version + 1, JSON.stringify(info), nowIso(), c.get('member').id)
      .run();
  } catch (err) {
    if (isUniqueViolation(err)) {
      const latest = await body(c.env.DB, circle);
      throw new AppError(
        'emergency_conflict',
        { latest },
        `${latest.updatedBy ?? 'Someone'} changed it just now. Your changes were not saved.`,
      );
    }
    throw err;
  }
  notify(c, circle.id); // FR-1510
  return c.json(await body(c.env.DB, circle));
});
