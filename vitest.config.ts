import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        // 017: tests never reach the real models; each one brings its own stand-in.
        remoteBindings: false,
        miniflare: {
          // 014: bound on the test app only; FR-1435's tests take it away again.
          kvNamespaces: ['OAUTH_KV'],
          bindings: {
            TEST_MIGRATIONS: migrations,
            SETUP_CODE: 'test-setup-code',
            SESSION_SECRET: 'test-session-secret-0123456789abcdef',
            // Test-only values: Telegram calls and push sends are stood in for (lib/outbound.ts).
            TELEGRAM_BOT_TOKEN: 'test-telegram-token',
            VAPID_PUBLIC_KEY: 'BEXbi4Y2jHkNVVit2ByRWSqb83eX2cYF0W45HyFFq1k_yuyCw_uF-QGdvUXnYqNIiw_lDKMtGyKbiHR4UVVA2Sc',
            VAPID_PRIVATE_KEY: 'TjNQujFn_sVs4okqCxoKFCRHMS6gX_MRLQM9ArQD8DU',
            VAPID_SUBJECT: 'mailto:test@example.invalid',
            // Empty on purpose: a developer's own .dev.vars never reaches a test (IMP-331), so no
            // test can call a real model or Google with a real key.
            GEMINI_API_KEY: '',
            GOOGLE_CLIENT_ID: '',
            GOOGLE_CLIENT_SECRET: '',
            COMPANION_VOICE_URL: '',
            E2E_CLOCK: '',
            E2E_GOOGLE: '',
          },
        },
      }),
    ],
    test: {
      include: ['tests/unit/**/*.test.ts', 'tests/api/**/*.test.ts'],
      setupFiles: ['./tests/setup.ts'],
    },
  };
});
