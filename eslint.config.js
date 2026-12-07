import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', '.wrangler', 'node_modules', 'playwright-report', 'test-results'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Use now() from src/worker/lib/clock.ts.' },
      ],
    },
    files: ['src/worker/**/*.ts'],
    ignores: ['src/worker/lib/clock.ts'],
  },
);
