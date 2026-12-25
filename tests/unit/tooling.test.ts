import { describe, expect, it } from 'vitest';

// What the project is built from and how it is deployed, read from package.json.
const raw = import.meta.glob('../../package.json', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const pkg = JSON.parse(Object.values(raw)[0]!) as {
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const shipped = Object.keys(pkg.dependencies);
const all = [...shipped, ...Object.keys(pkg.devDependencies)];

describe('tooling', () => {
  it("IMP-363: a deploy to Dad's app runs the gate before anything is built or sent", () => {
    expect(pkg.scripts.gate).toBe('npm run typecheck && npm run lint && npm test');
    const steps = pkg.scripts.deploy!.split('&&').map((s) => s.trim());
    const gate = steps.indexOf('npm run gate');
    expect(steps[0]).toBe('bash scripts/check-deploy.sh');
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(steps.indexOf('vite build'));
    expect(gate).toBeLessThan(steps.findIndex((s) => s.startsWith('wrangler')));
  });

  it('007 NFR-601: no push library, the Worker signs with WebCrypto', () => {
    expect(all.filter((d) => /web-?push|vapid|firebase|onesignal/i.test(d))).toEqual([]);
  });

  it('009 NFR-803: no chart library, the charts are hand-built SVG', () => {
    expect(
      all.filter((d) => /chart|recharts|^d3|victory|nivo|plotly|echarts|visx/i.test(d)),
    ).toEqual([]);
  });

  it('018 NFR-1803: jose is the only library added for Google sign-in', () => {
    expect(shipped.sort()).toEqual([
      '@cloudflare/workers-oauth-provider',
      '@fontsource-variable/atkinson-hyperlegible-mono',
      '@fontsource-variable/atkinson-hyperlegible-next',
      '@modelcontextprotocol/sdk',
      'hono',
      'jose',
      'react',
      'react-dom',
      'zod',
    ]);
  });
});
