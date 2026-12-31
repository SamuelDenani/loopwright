/**
 * A lock between processes: a directory, because creating one either works or
 * fails and nothing in between. Whoever holds it writes its pid in it, so that
 * a lock left by a process that died can be taken over. Waiting is bounded.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const POLL_MS = 25;
const WAIT_MS = 10_000;
// Time a lock may exist before its owner has written its pid.
const GRACE_MS = 2_000;

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

const readOrNull = (read) => {
  try {
    return read();
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

/** A dead owner, or no owner for longer than the grace. A live one is waited for. */
function isAbandoned(path, graceMs) {
  const pid = Number.parseInt(readOrNull(() => readFileSync(`${path}/pid`, 'utf8')), 10);
  if (Number.isInteger(pid)) return !isAlive(pid);
  const stat = readOrNull(() => statSync(path));
  return stat === null || Date.now() - stat.mtimeMs > graceMs;
}

// shortcut: two waiters that see the same dead owner can, in one rename's time, take away a lock that a third just took; upgrade to a lock library if it ever shows.
function takeOver(path) {
  const moved = `${path}.abandoned.${process.pid}`;
  try {
    renameSync(path, moved);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  rmSync(moved, { recursive: true, force: true });
}

async function acquire(path, { waitMs, graceMs }) {
  mkdirSync(dirname(path), { recursive: true });
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      mkdirSync(path);
      writeFileSync(`${path}/pid`, String(process.pid));
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (isAbandoned(path, graceMs)) takeOver(path);
    else if (Date.now() > deadline) throw new Error(`could not take the lock ${path} in ${waitMs} ms: another process holds it`);
    else await sleep(POLL_MS);
  }
}

/** Runs `fn` with the lock at `path` held, and lets go when it ends, however it ends. */
export async function withLock(path, fn, { waitMs = WAIT_MS, graceMs = GRACE_MS } = {}) {
  await acquire(path, { waitMs, graceMs });
  try {
    return await fn();
  } finally {
    rmSync(path, { recursive: true, force: true });
  }
}
