import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { HOST_ROOT } from '../../scripts/lib/paths.mjs';

// Everything a command touches in the world comes through here, so tests hand in their own.
export function realContext() {
  return {
    root: HOST_ROOT,
    home: homedir(),
    env: process.env,
    now: () => new Date(),
    exec: (file, args, { input, cwd } = {}) => {
      const { status, stdout, stderr, error } = spawnSync(file, args, { input, cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      return { status, stdout, stderr, error };
    },
    fetch: (...args) => globalThis.fetch(...args),
  };
}
