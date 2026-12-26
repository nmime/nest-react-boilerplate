// Rebuilds the bundle on every change and restarts the api, the worker and (with a token) the bot.
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { build } from 'vite';

const envFile = '../../.env';
if (existsSync(envFile)) process.loadEnvFile(envFile);
const entries = ['api', 'worker', ...(process.env.TELEGRAM_BOT_TOKEN ? ['bot'] : [])];

let running: ChildProcess[] = [];

async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
  await exited;
  clearTimeout(timer);
}

async function restart() {
  await Promise.all(running.map(stop));
  running = entries.map((entry) =>
    spawn(process.execPath, ['--enable-source-maps', '--import', './dist/instrumentation.js', `dist/${entry}.js`], {
      stdio: 'inherit',
    }),
  );
}

const watcher = await build({ logLevel: 'warn', build: { watch: {} } });
if (!('on' in watcher)) throw new Error('Vite did not start in watch mode');

// Restarts run one after another even when builds finish faster than the processes stop.
let queue = Promise.resolve();
watcher.on('event', (event) => {
  if (event.code === 'ERROR') console.error(event.error.message);
  if (event.code === 'END') queue = queue.then(restart);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    queue = queue.then(async () => {
      await Promise.all([watcher.close(), ...running.map(stop)]);
      process.exit(0);
    });
  });
}
