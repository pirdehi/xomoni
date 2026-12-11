// Runs a command as a heavy run (#649): it waits for the machine-wide lock of tooling/heavy-lock.mjs, runs, and gives
// the lock back when the command ends, with the command's exit code. In CI and on Vercel it runs the command at once.
//
//   node tooling/heavy-run.mjs next build
//
// apps/web's `npm run build` runs `next build` this way. Ctrl-C and a kill reach the command, and the lock is given back.
import { spawn } from 'node:child_process';
import { HELD_ENV, acquire } from './heavy-lock.mjs';

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('Usage: node tooling/heavy-run.mjs <command> [arguments…]');
  process.exit(2);
}

const handle = acquire([command, ...args].join(' '));
const env = handle ? { ...process.env, [HELD_ENV]: handle.token } : process.env;
// A shell only on Windows, where npm's commands are .cmd files.
const child = spawn(command, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
const forward = (signal) => child.kill(signal);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, forward);

child.on('error', (error) => {
  handle?.release();
  console.error(`heavy-run: can't run ${command}: ${error.message}`);
  process.exit(127);
});
child.on('exit', (code, signal) => {
  handle?.release();
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(name, forward);
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
