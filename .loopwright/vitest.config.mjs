import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The suite starts many real processes (git, node): 5 s does not fit a loaded runner, and a hang still fails.
    testTimeout: 20_000,
    include: ['tests/**/*.test.mjs'],
    reporters: ['default', 'json'],
    outputFile: { json: 'reports/test-results.json' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'reports/coverage',
      include: ['scripts/**/*.mjs', 'tracker/**/*.mjs', 'loop/**/*.mjs'],
    },
  },
});
