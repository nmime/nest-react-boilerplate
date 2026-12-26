import { bootTheme, configureZod, watchBoot } from '@app/client/boot';
import { bootScript } from '@app/tools/boot-script';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { bootTelegramTheme } from './src/telegram/boot-theme.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), bootScript([configureZod, bootTheme, bootTelegramTheme, watchBoot])],
  // One origin for everything, as in production.
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://localhost:3000', '/admin/': { target: 'http://localhost:5174', ws: true } },
  },
  // Telegram opens the Mini App in the webview of the phone, which can be several years old.
  build: { target: ['es2020', 'safari15', 'chrome100'], sourcemap: 'hidden' },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.spec.{ts,tsx}'],
    setupFiles: ['../../libs/frontend/ui/src/testing/setup.ts'],
    passWithNoTests: true,
    restoreMocks: true,
    unstubGlobals: true,
  },
});
