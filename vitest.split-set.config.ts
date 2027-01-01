import { defineConfig } from 'vitest/config';

/** The test set of the automatic split: a measurement, apart from the tests, which it would make much longer. `node tools/split-set.mjs run`, docs/development/SPLIT_TEST_SET.md. */
export default defineConfig({ test: { include: ['apps/web/src/split/splitSet.run.ts'], environment: 'node', testTimeout: 1_800_000, hookTimeout: 120_000, pool: 'forks' } });
