import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    restoreMocks: true,
    // The API suites share one PostgreSQL database and reset tenant tables
    // between cases, so files must not run concurrently.
    fileParallelism: false,
    // These are PostgreSQL integration tests that hash credentials with
    // Argon2id; the 5s default is too tight for a full attendance lifecycle.
    testTimeout: 30_000,
  },
});
