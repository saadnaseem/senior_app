import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', '.wrangler', 'node_modules', 'playwright-report', 'test-results', '.claude', '.gstack'] },
  // IMP-358: other sessions' worktrees live under .claude/; each has its own tsconfig.
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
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
