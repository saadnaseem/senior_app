// Local CPU benchmark for History / Trends / Report (improvements IMP-026). Not shipped, not in CI.
// Run: npx vitest run --config scripts/bench/vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', include: ['scripts/bench/*.bench.ts'] },
});
