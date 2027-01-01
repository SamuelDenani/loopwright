import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { HOST_ROOT } from '../../scripts/lib/paths.mjs';

// Runs a program, never through a shell. `env` replaces the child's whole environment, `timeout` is in milliseconds.
// At the timeout the child is killed with SIGKILL, which it cannot ignore. A child ended by a signal has `status` null and `signal` set.
export function exec(file, args, { input, cwd, timeout, env } = {}) {
  const { status, signal, stdout, stderr, error } = spawnSync(file, args, { input, cwd, timeout, env, killSignal: 'SIGKILL', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status, signal, stdout, stderr, error };
}

// Everything a command touches in the world comes through here, so tests hand in their own.
export function realContext() {
  return {
    root: HOST_ROOT,
    home: homedir(),
    env: process.env,
    now: () => new Date(),
    exec,
    fetch: (...args) => globalThis.fetch(...args),
  };
}
