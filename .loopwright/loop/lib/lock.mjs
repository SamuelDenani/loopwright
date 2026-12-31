/**
 * A lock between processes: a file that appears whole, with the pid of its owner
 * in it. It is written beside the lock and linked onto it, which is atomic and
 * fails when the lock exists, so a lock without an owner cannot be seen. When the
 * owner is dead, one process at a time, holding `<lock>.takeover` in the same
 * way, removes the lock, and only if it still names that dead pid. A takeover
 * left by a dead process is not guessed about: the wait ends, naming both files.
 */
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { randomBytes } from 'node:crypto';

const POLL_MS = 25;
const WAIT_MS = 10_000;

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

const without = (path, ignore) => {
  try {
    unlinkSync(path);
  } catch (error) {
    if (error.code !== ignore) throw error;
  }
};

/** The pid in the file, or null when there is no file. */
function ownerOf(path) {
  try {
    return Number.parseInt(readFileSync(path, 'utf8'), 10);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Creates `path` already holding our pid, or says (false) that it exists. */
function create(path) {
  const partial = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(partial, String(process.pid));
  try {
    linkSync(partial, path);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  } finally {
    unlinkSync(partial);
  }
}

/** Gives the file back, if it is still ours. */
function release(path) {
  if (ownerOf(path) === process.pid) without(path, 'ENOENT');
}

/** True when it held the takeover, so that whatever it found is settled and the lock is worth another try. */
function takeOver(path, deadPid) {
  const guard = `${path}.takeover`;
  if (!create(guard)) return false;
  try {
    // Read again, now that nobody else can be removing it: it may be another owner's by now.
    if (ownerOf(path) === deadPid) without(path, 'ENOENT');
    return true;
  } finally {
    release(guard);
  }
}

const notOurs = (path) => new Error(`${path} is not a lock of ours: it holds no pid. Remove it by hand if nothing uses it.`);

function gaveUp(path, waitMs) {
  const guardOwner = ownerOf(`${path}.takeover`);
  if (guardOwner !== null) {
    if (!Number.isInteger(guardOwner)) return notOurs(`${path}.takeover`);
    const state = isAlive(guardOwner) ? 'is held by a process that is still running' : 'was left by a process that is gone';
    return new Error(`could not take the lock ${path} in ${waitMs} ms: ${path}.takeover ${state} (pid ${guardOwner}). If it is gone, remove both files by hand.`);
  }
  return new Error(`could not take the lock ${path} in ${waitMs} ms: pid ${ownerOf(path)} holds it`);
}

async function acquire(path, waitMs) {
  mkdirSync(dirname(path), { recursive: true });
  const deadline = Date.now() + waitMs;
  for (;;) {
    if (create(path)) return;
    const pid = ownerOf(path);
    if (pid !== null && !Number.isInteger(pid)) throw notOurs(path);
    if (pid !== null && !isAlive(pid) && takeOver(path, pid)) continue;
    if (Date.now() > deadline) throw gaveUp(path, waitMs);
    await sleep(POLL_MS);
  }
}

/** Runs `fn` with the lock at `path` held, and lets go when it ends, however it ends. */
export async function withLock(path, fn, { waitMs = WAIT_MS } = {}) {
  await acquire(path, waitMs);
  try {
    return await fn();
  } finally {
    release(path);
  }
}
