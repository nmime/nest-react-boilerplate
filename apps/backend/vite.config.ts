import { isBuiltin } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
import manifest from './package.json' with { type: 'json' };

const packageName = (id: string) =>
  id
    .split('/')
    .slice(0, id.startsWith('@') ? 2 : 1)
    .join('/');

/** Workspace libs go into the bundle. Npm packages stay outside, so this app must declare the ones its libs use. */
function externalPackages(): Plugin {
  return {
    name: 'external-packages',
    apply: 'build',
    enforce: 'pre',
    resolveId(id, importer) {
      if (!importer || /^[./\0]|^[a-z]:/i.test(id) || id.startsWith('@app/')) return null;
      if (!isBuiltin(id) && !Object.hasOwn(manifest.dependencies, packageName(id))) {
        this.error(`Add "${packageName(id)}" to the dependencies of apps/backend/package.json (used by ${importer})`);
      }
      return { id, external: true };
    },
  };
}

export default defineConfig({
  plugins: [externalPackages()],
  build: {
    ssr: true,
    target: 'node24',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    rolldownOptions: {
      input: {
        instrumentation: 'src/instrumentation.ts',
        api: 'src/api/main.ts',
        worker: 'src/worker/main.ts',
        bot: 'src/bot/main.ts',
        cli: 'src/cli/main.ts',
      },
      output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name].js' },
    },
  },
});
