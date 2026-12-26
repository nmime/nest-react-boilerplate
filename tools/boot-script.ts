import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * Serves self-contained functions as a small blocking script in front of everything else, so the page never flashes
 * the wrong theme and libraries find their settings when they load. It is a file of its own because the content security policy allows no inline scripts.
 */
export function bootScript(boots: readonly (() => void)[], base = '/'): Plugin {
  const source = boots.map((boot) => `(${boot})();`).join('\n');
  const fileName = `assets/boot-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.js`;
  return {
    name: 'boot-script',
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
