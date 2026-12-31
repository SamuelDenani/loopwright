import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { HOST_ROOT } from '../../scripts/lib/paths.mjs';

// Runs a program, never through a shell. `env` replaces the child's whole environment, `timeout` is in milliseconds.
export function exec(file, args, { input, cwd, timeout, env } = {}) {
  const { status, stdout, stderr, error } = spawnSync(file, args, { input, cwd, timeout, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status, stdout, stderr, error };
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
