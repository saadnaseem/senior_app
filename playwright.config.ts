import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:8788',
    browserName: 'chromium',
    // PW_CHANNEL=chrome uses the installed Google Chrome instead of Playwright's own build.
    channel: process.env.PW_CHANNEL || undefined,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
  // One database per run: the schedule tests use the circle the join tests set up.
  projects: [
    { name: 'circle', testMatch: 'join.spec.ts' },
    { name: 'schedule', testMatch: 'schedule.spec.ts', dependencies: ['circle'] },
    { name: 'today', testMatch: 'today.spec.ts', dependencies: ['schedule'] },
    { name: 'history', testMatch: 'history.spec.ts', dependencies: ['today'] },
    { name: 'custom', testMatch: 'custom.spec.ts', dependencies: ['history'] },
    { name: 'improvements', testMatch: 'improvements.spec.ts', dependencies: ['custom'] },
    { name: 'batch6', testMatch: 'batch6.spec.ts', dependencies: ['custom'] },
  ],
  webServer: {
    command: 'bash scripts/e2e-server.sh',
    url: 'http://localhost:8788/api/health',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
