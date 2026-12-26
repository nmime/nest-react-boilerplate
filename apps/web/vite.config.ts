import { createHash } from 'node:crypto';
import { bootTheme } from '@app/client/boot-theme';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { bootTelegramTheme, watchBoot } from './src/boot.ts';

/**
 * Serves the boot functions as a small blocking script in front of everything else, so the page never flashes the
 * wrong theme. It is a file of its own because the content security policy allows no inline scripts.
 */
function bootScript(): Plugin {
  const source = [bootTheme, bootTelegramTheme, watchBoot].map((boot) => `(${boot})();`).join('\n');
  const fileName = `assets/boot-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.js`;
  return {
    name: 'boot-script',
    transformIndexHtml: () => [{ tag: 'script', attrs: { src: `/${fileName}` }, injectTo: 'head-prepend' }],
    configureServer(server) {
      server.middlewares.use(`/${fileName}`, (_request, response) => {
        response.setHeader('content-type', 'text/javascript');
        response.end(source);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName, source });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), bootScript()],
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
