// `pnpm dev`: starts the services, prepares the database, then runs the backend, the web app and the admin console.
import { spawn, spawnSync } from 'node:child_process';

function run(command: string, args: string[]) {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit' });
  if (error) {
    const hint = 'code' in error && error.code === 'ENOENT' ? `install "${command}" first` : error.message;
    console.error(`Cannot run "${command}": ${hint}`);
  }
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

const projects = ['@app/backend', '@app/web', '@app/admin'].flatMap((name) => ['--filter', name]);
const servers = spawn('pnpm', ['--parallel', ...projects, 'run', 'dev'], { stdio: 'inherit' });

// Ctrl+C reaches the servers directly; stay alive until they have shut down.
let interrupted = false;
process.on('SIGINT', () => (interrupted = true));
servers.on('exit', (code) => process.exit(interrupted ? 0 : (code ?? 1)));
