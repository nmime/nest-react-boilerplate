import { defineConfig } from 'vitest/config';

// Unit tests of every Node project. Vitest finds this file upwards and keeps the project folder as its root.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['**/*.spec.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.int.spec.ts'],
    passWithNoTests: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
