import { defineConfig } from '@playwright/test';
import { pickZone } from './tests/e2e/zone';

// IMP-066: Dad's zone for this run, picked once so every spec and worker uses the same one.
process.env.E2E_ZONE ??= pickZone();

// E2E_PORT lets two checkouts run the suite at once (default 8788).
const PORT = Number(process.env.E2E_PORT ?? 8788);
const ORIGIN = `http://localhost:${PORT}`;
// Tech-stack §8: the second server, whose clock the tests set. 100 above the first one's port.
process.env.E2E_CLOCK_PORT ??= String(PORT + 100);
const CLOCK_ORIGIN = `http://localhost:${process.env.E2E_CLOCK_PORT}`;
// 018: the third server, with Google sign-in on, and the stand-in for Google its tests run.
process.env.E2E_GOOGLE_PORT ??= String(PORT + 200);
process.env.E2E_FAKE_GOOGLE_PORT ??= String(PORT + 300);
const GOOGLE_ORIGIN = `http://localhost:${process.env.E2E_GOOGLE_PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: ORIGIN,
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
    { name: 'batch6', testMatch: 'batch6.spec.ts', dependencies: ['improvements'] },
    { name: 'batch8', testMatch: 'batch8.spec.ts', dependencies: ['batch6'] },
    { name: 'review', testMatch: 'review.spec.ts', dependencies: ['batch8'] },
    { name: 'speed', testMatch: 'speed.spec.ts', dependencies: ['review'] },
    { name: 'kinds', testMatch: 'kinds.spec.ts', dependencies: ['speed'] },
    { name: 'frame', testMatch: 'frame.spec.ts', dependencies: ['kinds'] },
    { name: 'review-fixes', testMatch: 'review-fixes.spec.ts', dependencies: ['frame'] },
    { name: 'backlog', testMatch: 'backlog.spec.ts', dependencies: ['review-fixes'] },
    { name: 'claim', testMatch: 'claim.spec.ts', dependencies: ['backlog'] },
    { name: 'review-dec10', testMatch: 'review-dec10.spec.ts', dependencies: ['claim'] },
    { name: 'dec10-today', testMatch: 'dec10-today.spec.ts', dependencies: ['review-dec10'] },
    { name: 'review-dec11', testMatch: 'review-dec11.spec.ts', dependencies: ['dec10-today'] },
    { name: 'dec13', testMatch: 'dec13.spec.ts', dependencies: ['review-dec11'] },
    { name: 'audit-dec13', testMatch: 'audit-dec13.spec.ts', dependencies: ['dec13'] },
    { name: 'schedule-rules', testMatch: 'schedule-rules.spec.ts', dependencies: ['audit-dec13'] },
    { name: 'dec23-today', testMatch: 'dec23-today.spec.ts', dependencies: ['schedule-rules'] },
    { name: 'app-web-dec23', testMatch: 'app-web-dec23.spec.ts', dependencies: ['dec23-today'] },
    { name: 'emergency', testMatch: 'emergency.spec.ts', dependencies: ['app-web-dec23'] },
    { name: 'assistants', testMatch: 'assistants.spec.ts', dependencies: ['emergency'] },
    {
      name: 'speak',
      testMatch: 'speak.spec.ts',
      dependencies: ['emergency'],
      // A microphone that beeps, already allowed.
      use: {
        launchOptions: {
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
        },
      },
    },
    {
      name: 'companion',
      testMatch: 'companion.spec.ts',
      dependencies: ['speak'],
      // A microphone that beeps, already allowed.
      use: {
        launchOptions: {
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
        },
      },
    },
    // On the clock server, with its own chart: needs nothing from the projects above.
    { name: 'clock', testMatch: 'clock.spec.ts', use: { baseURL: CLOCK_ORIGIN } },
    // The same chart and clock, from the Tuesday after.
    {
      name: 'dec24-today',
      testMatch: 'dec24-today.spec.ts',
      use: { baseURL: CLOCK_ORIGIN },
      dependencies: ['clock'],
    },
    // 018: also with its own chart.
    { name: 'google', testMatch: 'google.spec.ts', use: { baseURL: GOOGLE_ORIGIN } },
  ],
  // Started one after the other: the others serve the first one's build.
  webServer: [
    {
      command: 'bash scripts/e2e-server.sh',
      url: `${ORIGIN}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'bash scripts/e2e-server.sh clock',
      url: `${CLOCK_ORIGIN}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'bash scripts/e2e-server.sh google',
      url: `${GOOGLE_ORIGIN}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
