import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Integration tests against a real Postgres and Redis.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['**/*.int.spec.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    globalSetup: [fileURLToPath(new URL('./libs/backend/database/src/testing/global-setup.ts', import.meta.url))],
    passWithNoTests: true,
    restoreMocks: true,
    unstubEnvs: true,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
