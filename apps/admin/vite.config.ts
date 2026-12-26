import { bootTheme, configureZod, watchBoot } from '@app/client/boot';
import { bootScript } from '@app/tools/boot-script';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const base = '/admin/';

export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), bootScript([configureZod, bootTheme, watchBoot], base)],
  server: { port: 5174, strictPort: true, proxy: { '/api': 'http://localhost:3000' } },
  build: { sourcemap: 'hidden' },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.spec.{ts,tsx}'],
    setupFiles: ['../../libs/frontend/ui/src/testing/setup.ts'],
    env: { BASE_URL: base },
    passWithNoTests: true,
    restoreMocks: true,
    unstubGlobals: true,
  },
});
