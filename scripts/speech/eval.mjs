// npm run eval:speech [-- --text]: every phrase in phrases.mjs, said aloud by this Mac in two
// voices, through the real models and the app's own code. Costs a little of the daily allowance.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ITEMS, NOW, PHRASES, ZONE } from './phrases.mjs';

const text = process.argv.includes('--text');
const PORT = process.env.PORT ?? '8799';
const VOICES = (process.env.VOICES ?? 'Samantha,Rishi').split(',');
const dir = join(tmpdir(), 'speech-eval');
mkdirSync(dir, { recursive: true });

function clip(voice, say, i) {
  const m4a = join(dir, `${voice}-${i}-${Buffer.from(say).toString('base64url').slice(-24)}.mp4`);
  if (!existsSync(m4a)) {
    const aiff = join(dir, 'say.aiff');
    execFileSync('say', ['-v', voice, '-o', aiff, say]);
    // As an iPhone records: AAC in MP4, one channel, 64 kbps.
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      aiff,
      '-ac',
      '1',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      m4a,
    ]);
  }
  return readFileSync(m4a).toString('base64');
}

const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: ZONE,
  dateStyle: 'short',
  timeStyle: 'short',
});
const got = (d) => ({
  what:
    d.kind === 'urine'
      ? `urine ${d.volumeMl}`
      : d.kind === 'bp'
        ? `bp ${d.systolic}/${d.diastolic} p${d.pulse}`
        : `${d.itemId} ${d.value}`,
  at: d.takenAt ? clock.format(new Date(d.takenAt)) : 'asks',
});
const wanted = (w) => ({
  what:
    w.kind === 'urine'
      ? `urine ${w.ml}`
      : w.kind === 'bp'
        ? `bp ${w.top}/${w.bottom} p${w.pulse}`
        : `${w.item} ${w.value}`,
  at: w.at ?? clock.format(new Date(NOW)),
});

const env = process.env.GEMINI_API_KEY
  ? ['--var', `GEMINI_API_KEY:${process.env.GEMINI_API_KEY}`]
  : [];
const server = spawn(
  'npx',
  [
    'wrangler',
    'dev',
    '--persist-to',
    join(dir, PORT),
    '-c',
    'scripts/speech/wrangler.jsonc',
    '--port',
    PORT,
    '--inspector-port',
    '0',
    '--show-interactive-dev-session=false',
    ...env,
  ],
  { stdio: ['ignore', 'pipe', 'pipe'], detached: true },
);
let log = '';
for (const s of [server.stdout, server.stderr]) s.on('data', (d) => (log += d));
const url = `http://localhost:${PORT}`;
for (let i = 0; !/Ready on/.test(log); i++) {
  if (i > 120) throw new Error(`The eval server did not start:\n${log}`);
  await new Promise((r) => setTimeout(r, 500));
}

const jobs = (text ? ['typed'] : VOICES).flatMap((voice) =>
  PHRASES.map((p, i) => ({ voice, i, ...p })),
);
const results = [];
// PER_MINUTE=7: starts no more than this many a minute (a free Google key allows 15 calls).
const gap = process.env.PER_MINUTE ? 60_000 / Number(process.env.PER_MINUTE) : 0;
let next = performance.now();
const take = async () => {
  for (let j; (j = jobs.shift());) {
    const input =
      j.voice === 'typed'
        ? { text: j.say }
        : { audio: clip(j.voice, j.say, j.i), type: 'audio/mp4' };
    if (gap) {
      const at = (next = Math.max(next + gap, performance.now()));
      await new Promise((r) => setTimeout(r, at - performance.now()));
    }
    const t0 = performance.now();
    const res = await fetch(url, {
      method: 'POST',
      body: JSON.stringify({
        ...input,
        items: ITEMS,
        zone: ZONE,
        now: NOW,
        model: process.env.MODEL,
      }),
    });
    const out = await res.json();
    const ms = Math.round(performance.now() - t0);
    const have = (out.drafts ?? []).map(got);
    const want = j.want.map(wanted);
    const left = [...have];
    let right = 0;
    for (const w of want) {
      const k = left.findIndex((h) => h.what === w.what && (w.at === 'any' || h.at === w.at));
      if (k < 0) continue;
      left.splice(k, 1);
      right++;
    }
    // A number shown that is not the right one for that reading: the mistake that matters.
    const wrong = left.filter(
      (h) =>
        !want.some((w) => w.what === h.what) &&
        /\d/.test(h.what) &&
        !want.some((w) => fits(h.what, w.what)),
    );
    results.push({
      ...j,
      ms,
      out,
      have,
      want,
      right,
      ok: !out.error && right === want.length && !left.length,
      wrong: wrong.length,
    });
  }
};
/** Every number shown is right; the rest was left empty. */
function fits(h, w) {
  const a = h.split(/[ /]/),
    b = w.split(/[ /]/);
  return a.length === b.length && a.every((x, k) => x === b[k] || /null$/.test(x));
}
await Promise.all(Array.from({ length: 10 }, take));
process.kill(-server.pid);

results.sort((a, b) => a.voice.localeCompare(b.voice) || a.i - b.i);
for (const r of results.filter((x) => !x.ok))
  console.log(
    `${r.wrong ? 'WRONG' : 'miss '} ${r.voice}: "${r.say}"\n      heard "${r.out.heard ?? r.out.error}"\n      want ${JSON.stringify(r.want)}\n      got  ${JSON.stringify(r.have)}${r.out.notSaved?.length ? `\n      not saved ${JSON.stringify(r.out.notSaved)}` : ''}${r.raw ? `\n      asked again: ${r.raw}` : ''}`,
  );
const n = results.reduce((a, r) => a + r.want.length, 0);
const right = results.reduce((a, r) => a + r.right, 0);
const ms = results.map((r) => r.ms).sort((a, b) => a - b);
console.log(
  `\n${results.length} recordings, ${n} readings: ${right} right (${((100 * right) / n).toFixed(1)}%), ${results.reduce((a, r) => a + r.wrong, 0)} shown with a wrong number.`,
);
console.log(
  `Time: half within ${ms[ms.length >> 1]} ms, 95% within ${ms[Math.floor(ms.length * 0.95)]} ms.`,
);
writeFileSync(join(dir, text ? 'last-typed.json' : 'last.json'), JSON.stringify(results, null, 1));
