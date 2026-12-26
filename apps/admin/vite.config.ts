import { createHash } from 'node:crypto';
import { bootTheme } from '@app/client/boot-theme';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const base = '/admin/';

/**
 * Serves bootTheme as a small blocking script in front of everything else, so the page never flashes the wrong theme.
 * It is a file of its own because the content security policy allows no inline scripts.
 */
function themeScript(): Plugin {
  const source = `(${bootTheme})();`;
  const fileName = `assets/theme-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.js`;
  return {
    name: 'theme-script',
    transformIndexHtml: () => [{ tag: 'script', attrs: { src: base + fileName }, injectTo: 'head-prepend' }],
    configureServer(server) {
      server.middlewares.use(base + fileName, (_request, response) => {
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
  base,
  plugins: [react(), tailwindcss(), themeScript()],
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
