/** Runs a command through the shell, from `cwd`, with stdin closed and a time limit, and keeps the end of what it printed. */
import { spawn } from 'node:child_process';

const KEEP_BYTES = 256 * 1024;
export const TAIL_LINES = 20;

const tailOf = (text) => text.split('\n').filter((line, at, all) => line !== '' || at < all.length - 1).slice(-TAIL_LINES).join('\n');

/** `{ code, signal, timedOut, tail }`. The command and everything it started are killed at the limit. */
export function runShell(command, { cwd, timeoutMs }) {
  return new Promise((done) => {
    // Its own process group, so that the limit reaches what the shell started and not only the shell.
    const child = spawn('/bin/sh', ['-c', command], { cwd, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let output = '';
    let timedOut = false;
    const keep = (chunk) => { output = (output + chunk).slice(-KEEP_BYTES); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }, timeoutMs);
    const end = (result) => {
      clearTimeout(timer);
      done({ timedOut, tail: tailOf(output), ...result });
    };
    child.on('error', (error) => end({ code: 127, signal: null, tail: error.message }));
    child.on('close', (code, signal) => end({ code, signal }));
  });
}
