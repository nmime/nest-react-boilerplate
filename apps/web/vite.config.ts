import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:3000' } },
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
