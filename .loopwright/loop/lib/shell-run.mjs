/**
 * Runs a command through the shell, from `cwd`, with stdin closed and a time limit, and keeps the
 * end of what it printed. Each command has a process group of its own. The command is over when
 * the shell exits, after a short drain of its output: what it started in the background (a
 * server that a later command needs) is alive until the caller kills the group, or the limit
 * does, or a signal reaches this process.
 */
import { spawn } from 'node:child_process';
import { constants } from 'node:os';

const KEEP_BYTES = 256 * 1024;
const DRAIN_MS = 150;
export const TAIL_LINES = 20;
export const TAIL_CHARS = 4000;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

const groups = new Set();

const tailOf = (text) => text.split('\n').filter((line, at, all) => line !== '' || at < all.length - 1).slice(-TAIL_LINES).join('\n').slice(-TAIL_CHARS);

/** Kills everything in the group that a command started, if anything is left. */
export function killGroup(pid) {
  // A group that was never there (the spawn failed) or is already gone is left alone: its number may be another process's by now.
  if (!groups.delete(pid)) return;
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

const killAll = () => [...groups].forEach(killGroup);

/** `{ code, signal, timedOut, tail, group }`. At the limit the whole group is killed. */
export function runShell(command, { cwd, timeoutMs }) {
  return new Promise((done) => {
    const child = spawn('/bin/sh', ['-c', command], { cwd, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    if (child.pid !== undefined) groups.add(child.pid);
    let output = '';
    let timedOut = false;
    const keep = (chunk) => { output = (output + chunk).slice(-KEEP_BYTES); };
    const ended = [child.stdout, child.stderr].map((stream) => new Promise((end) => stream.on('end', end).on('error', end)));
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(child.pid);
    }, timeoutMs);
    const end = async (result) => {
      clearTimeout(timer);
      // A process that still holds the pipes open must not hold us: the drain is short.
      await Promise.race([Promise.all(ended), new Promise((wait) => setTimeout(wait, DRAIN_MS))]);
      child.stdout.destroy();
      child.stderr.destroy();
      done({ timedOut, tail: tailOf(output), group: child.pid, ...result });
    };
    child.on('error', (error) => end({ code: 127, signal: null, tail: error.message }));
    child.on('exit', (code, signal) => end({ code, signal }));
  });
}

/** Runs `fn` with SIGINT, SIGTERM and SIGHUP killing every group that is running, and the process exiting as a shell does (128 and the signal). */
export async function guarded(fn) {
  const handlers = SIGNALS.map((signal) => [signal, () => { killAll(); process.exit(128 + constants.signals[signal]); }]);
  for (const [signal, handler] of handlers) process.on(signal, handler);
  try {
    return await fn();
  } finally {
    for (const [signal, handler] of handlers) process.off(signal, handler);
    killAll();
  }
}
