// Changes that wait for a board that is down: one JSON object per line in ~/.loopwright/tracker/queue/<owner>--<repo>.jsonl,
// appended and replayed under a lock, so that two processes never write at once and a crash replays at most one entry again.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TrackerError } from './errors.mjs';
import { MERGE_STANDS } from './refusals.mjs';
import { repoName } from './repo.mjs';

const COMMANDS = ['comment', 'pr', 'block', 'finish'];
const WAIT_MS = 60_000;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isEntry = (one) => isObject(one) && COMMANDS.includes(one.command) && ['at', 'ref', 'card'].every((key) => typeof one[key] === 'string')
  && (one.piece === null || typeof one.piece === 'string') && isObject(one.args);

export const queueFile = (ctx) => join(ctx.home, '.loopwright', 'tracker', 'queue', `${repoName(ctx).toLowerCase().replace('/', '--')}.jsonl`);
export const what = ({ command, ref, args }) => `${command} ${ref}${command === 'finish' ? ` (PR #${args.pr})` : ''}`;

/** The entries of the file, in order; none when there is no file. A line that is not an entry stops everything: nothing is guessed. */
export function readEntries(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').flatMap((line, index, all) => {
    if (line === '' && index === all.length - 1) return [];
    let found;
    try {
      found = JSON.parse(line);
    } catch {
      found = null;
    }
    if (isEntry(found)) return [found];
    throw new TrackerError(`${file} line ${index + 1} is not a queued change, so nothing was replayed and nothing was dropped. Fix or delete that line by hand, then run the command again.`, 2);
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return error.code === 'EPERM';
  }
};
// shortcut: a lock whose process died between creating it and writing its number reads as held, and the wait ends in exit 2 that says to delete it.
const holder = (lock) => {
  try {
    return Number.parseInt(readFileSync(lock, 'utf8'), 10);
  } catch {
    return null;
  }
};

// A file made only if it is not there yet, holding the number of this process.
function create(path) {
  try {
    writeFileSync(path, `${process.pid}\n`, { flag: 'wx', mode: 0o600 });
    return true;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return false;
  }
}

// Only one process at a time looks at a lock whose process is gone, and it looks again before it removes it: renaming it away and putting it back,
// as first designed, let a second process in whenever a third took the lock between the two (1 run in 10 with 8 processes).
// shortcut: a process that dies inside this look leaves `<lock>.takeover` behind, and every wait ends in exit 2 that says to delete it.
function takeOver(lock, dead) {
  const mutex = `${lock}.takeover`;
  if (!create(mutex)) return;
  try {
    if (holder(lock) === dead) rmSync(lock, { force: true });
  } finally {
    rmSync(mutex, { force: true });
  }
}

function take(lock) {
  if (create(lock)) return true;
  const pid = holder(lock);
  if (pid && !alive(pid)) takeOver(lock, pid);
  return false;
}

/** Runs `work` while this process alone holds `<file>.lock`. */
export async function locked(ctx, file, work) {
  const lock = `${file}.lock`;
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const until = Date.now() + (ctx.queueWaitMs ?? WAIT_MS);
  while (!take(lock)) {
    if (Date.now() > until) throw new TrackerError(`Another tracker command (process ${holder(lock)}) has held ${lock} for more than ${(ctx.queueWaitMs ?? WAIT_MS) / 1000} seconds. Wait for it to finish. If that process is not running, delete ${lock} (and ${lock}.takeover, if it is there) and run the command again.`, 2);
    await sleep(20 + Math.random() * 30);
  }
  try {
    return await work();
  } finally {
    if (holder(lock) === process.pid) rmSync(lock, { force: true });
  }
}

export const appendEntry = (ctx, one) => {
  const file = queueFile(ctx);
  // One write of one whole line.
  return locked(ctx, file, async () => appendFileSync(file, `${JSON.stringify(one)}\n`, { mode: 0o600 }));
};

function rewrite(file, entries) {
  const temp = `${file}.tmp-${process.pid}`;
  writeFileSync(temp, entries.map((one) => `${JSON.stringify(one)}\n`).join(''), { mode: 0o600 });
  renameSync(temp, file);
}

const waiting = (file) => existsSync(file) && statSync(file).size > 0;
const dropped = (one, error) => `dropped: ${what(one)}: ${error.message}${one.command === 'finish' && !error.message.includes(MERGE_STANDS) ? ` ${MERGE_STANDS}` : ''}`;

/**
 * Applies the entries one by one, in order. A board that is down stops it, keeping that entry and what follows; one that refuses (exit 1) drops that entry and goes on.
 * Anything else stops it too, with the entry kept. `{ report, stopped }`: what was done, and the error that stopped it.
 */
export async function replayQueue(ctx, apply) {
  const file = queueFile(ctx);
  if (!waiting(file)) return { report: [], stopped: null };
  return locked(ctx, file, async () => {
    const pending = readEntries(file);
    const report = [];
    let stopped = null;
    while (pending.length) {
      try {
        await apply(pending[0], { replayed: true });
        report.push(`replayed: ${what(pending[0])}`);
      } catch (error) {
        if (!(error instanceof TrackerError) || error.code !== 1) {
          stopped = error;
          break;
        }
        report.push(dropped(pending[0], error));
      }
      pending.shift();
      rewrite(file, pending);
    }
    if (pending.length) report.push(`waiting: ${pending.length} queued change(s) still wait for the board`);
    return { report, stopped };
  });
}
