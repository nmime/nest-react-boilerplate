// Rebuilds the bundle on every change and restarts the api, the worker and (with a token) the bot.
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { build } from 'vite';

const envFile = '../../.env';
if (existsSync(envFile)) process.loadEnvFile(envFile);
const entries = ['api', 'worker', ...(process.env.TELEGRAM_BOT_TOKEN ? ['bot'] : [])];

let running: ChildProcess[] = [];
let ending = false;

/** Without a signal it only waits: the process was told to stop by somebody else. */
async function stop(child: ChildProcess, signal?: NodeJS.Signals) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  if (signal) child.kill(signal);
  const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
  await exited;
  clearTimeout(timer);
}

async function restart() {
  await Promise.all(running.map((child) => stop(child, 'SIGTERM')));
  if (ending) return;
  running = entries.map((entry) =>
    spawn(process.execPath, ['--enable-source-maps', '--import', './dist/instrumentation.js', `dist/${entry}.js`], {
      stdio: 'inherit',
      // The build above has set NODE_ENV to production in this process.
      env: { ...process.env, NODE_ENV: 'development' },
    }),
  );
}

const watcher = await build({ logLevel: 'warn', build: { watch: {} } });
if (!('on' in watcher)) throw new Error('Vite did not start in watch mode');

// Restarts run one after another even when builds finish faster than the processes stop.
let queue = Promise.resolve();
let failed = false;
watcher.on('event', (event) => {
  if (event.code === 'START') failed = false;
  if (event.code === 'ERROR') {
    failed = true;
    console.error(event.error.message);
  }
  // After a failed build the last good version keeps running.
  if (event.code === 'END' && !failed) queue = queue.then(restart);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    ending = true;
    queue = queue.then(async () => {
      // Ctrl+C has reached every process of the terminal already, and a second signal would cut them off.
      const forward = signal === 'SIGINT' ? undefined : signal;
      await Promise.all([watcher.close(), ...running.map((child) => stop(child, forward))]);
      process.exit(0);
    });
  });
}
