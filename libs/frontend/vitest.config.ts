import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit tests of the frontend libs, in a simulated browser.
export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.spec.{ts,tsx}'],
    setupFiles: [fileURLToPath(new URL('./ui/src/testing/setup.ts', import.meta.url))],
    passWithNoTests: true,
    restoreMocks: true,
    unstubGlobals: true,
  },
});
