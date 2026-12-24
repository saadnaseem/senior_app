// 016 TG-1610: today's API tests with the app inside one circle's object (tests/object-setup.ts).
// Run with `npm run test:object`. `npm test` keeps running them on D1.
import { defineConfig } from 'vitest/config';
import base from './vitest.config';

export default defineConfig(async () => {
  const config = await base({ command: 'serve', mode: 'test' });
  return {
    ...config,
    test: {
      ...config.test,
      include: ['tests/api/**/*.test.ts'],
      // These already run on both kinds of database themselves.
      exclude: ['tests/api/isolation.test.ts', 'tests/api/circle-object.test.ts'],
      setupFiles: ['./tests/object-setup.ts'],
    },
  };
});
