import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOST_ROOT } from '../../scripts/lib/paths.mjs';

// Runs a program, never through a shell. `env` replaces the child's whole environment, `timeout` is in milliseconds, `stdoutToFile` is for a long print (see execToFile).
// At the timeout the child is killed with SIGKILL, which it cannot ignore. A child ended by a signal has `status` null and `signal` set.
export function exec(file, args, { input, cwd, timeout, env, stdio, stdoutToFile } = {}) {
  if (stdoutToFile) return execToFile(file, args, { input, cwd, timeout, env });
  const { status, signal, stdout, stderr, error } = spawnSync(file, args, { input, cwd, timeout, env, stdio, killSignal: 'SIGKILL', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status, signal, stdout, stderr, error };
}

// The same, with stdout written to a private file and read back. A program that exits right after a long print can lose what a pipe
// did not take yet, and it still exits 0: agentop does that with a long list of sessions. A file takes all of it.
function execToFile(file, args, options = {}) {
  let dir;
  let out;
  try {
    dir = mkdtempSync(join(tmpdir(), 'loopwright-exec-'));
    const path = join(dir, 'stdout');
    out = openSync(path, 'w', 0o600);
    const result = exec(file, args, { ...options, stdio: ['pipe', out, 'pipe'] });
    return { ...result, stdout: readFileSync(path, 'utf8') };
  } catch (error) {
    return { status: null, signal: null, stdout: '', stderr: '', error };
  } finally {
    if (out !== undefined) closeSync(out);
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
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
