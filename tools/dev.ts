// `pnpm dev`: starts the services, prepares the database, then runs the backend, the web app and the admin console.
import { spawnSync } from 'node:child_process';

function run(command: string, args: string[]) {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

run('docker', ['compose', 'up', '--detach', '--wait']);
run('pnpm', ['db:migrate']);
run('pnpm', ['db:seed']);

console.log(`
  Web      http://localhost:5173
  Admin    http://localhost:5174/admin/
  API docs http://localhost:3000/api/docs
  Mail     http://localhost:58025
  Sign in  admin@example.com or user@example.com, password "password1234"
`);

// Ctrl+C reaches the children directly; stay alive until they have shut down.
process.on('SIGINT', () => undefined);
run('pnpm', ['--parallel', '--filter', '@app/backend', '--filter', '@app/web', '--filter', '@app/admin', 'run', 'dev']);
