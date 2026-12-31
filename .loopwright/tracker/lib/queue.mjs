// Changes that wait for a board that is down: one JSON object per line in ~/.loopwright/tracker/queue/<owner>--<repo>.jsonl,
// appended and replayed under a lock, so that two processes never write at once and a crash replays at most one entry again.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TrackerError } from './errors.mjs';
import { MERGE_STANDS } from './refusals.mjs';
import { repoName } from './repo.mjs';
import { createWhole } from './whole-file.mjs';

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
const holder = (lock) => {
  try {
    return Number.parseInt(readFileSync(lock, 'utf8'), 10);
  } catch {
    return null;
  }
};

// Only one process at a time looks at a lock whose process is gone, and it looks again before it removes it: renaming it away and putting it back,
// as first designed, let a second process in whenever a third took the lock between the two (1 run in 10 with 8 processes).
// shortcut: a process that dies inside this look leaves `<lock>.takeover` behind, and every wait ends in exit 2 that says to delete it.
function takeOver(lock, dead) {
  const mutex = `${lock}.takeover`;
  if (!createWhole(mutex, `${process.pid}\n`)) return;
  try {
    if (holder(lock) === dead) rmSync(lock, { force: true });
  } finally {
    rmSync(mutex, { force: true });
  }
}

function take(lock) {
  if (createWhole(lock, `${process.pid}\n`)) return true;
  const pid = holder(lock);
  if (pid && !alive(pid)) takeOver(lock, pid);
  return false;
}

const WHY = { EACCES: 'it is not writable', EPERM: 'it is not writable', EROFS: 'it is read-only', ENOSPC: 'the disk is full', EFBIG: 'the file would grow too large', EISDIR: 'it is a folder', ENOTDIR: 'it is not a folder' };

// A failure of the file system is exit 2 that names the path and says what did not happen: no raw system error reaches a person.
function fileFailure(error, file, lost) {
  if (!error?.syscall) return error;
  return new TrackerError(`Cannot use ${error.path ?? file} (${WHY[error.code] ?? error.code}). ${lost} Make it writable or free some space, then run the command again.`, 2);
}

/** Runs `work` while this process alone holds `<file>.lock`. `lost` says what did not happen when the queue cannot be used. */
export async function locked(ctx, file, work, lost = '') {
  const lock = `${file}.lock`;
  const wait = (ctx.queueWaitMs ?? WAIT_MS) / 1000;
  const until = Date.now() + wait * 1000;
  let held = false;
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    while (!(held = take(lock))) {
      if (Date.now() > until) throw new TrackerError(`Another tracker command (process ${holder(lock)}) has held ${lock} for more than ${wait} seconds. Wait for it to finish. If that process is not running, delete ${lock} (and ${lock}.takeover, if it is there) and run the command again. ${lost}`.trim(), 2);
      await sleep(20 + Math.random() * 30);
    }
    return await work();
  } catch (error) {
    throw fileFailure(error, file, lost);
  } finally {
    // A lock that holds another process's number is not ours to remove.
    if (held && holder(lock) === process.pid) rmSync(lock, { force: true });
  }
}

// One write of one whole line; one that fails leaves the file as it was, not with half a line. `lost` says what did not happen.
function appendLine(file, line, lost) {
  const size = existsSync(file) ? statSync(file).size : 0;
  try {
    appendFileSync(file, line, { mode: 0o600 });
  } catch (error) {
    // A file that did not grow has nothing to cut back: the failure is reported as it is.
    if ((existsSync(file) ? statSync(file).size : 0) === size) throw error;
    try {
      truncateSync(file, size);
    } catch (cut) {
      throw new TrackerError(`Cannot write ${file} (${WHY[error.code] ?? error.code}), and it now ends in half a line that could not be cut off (${WHY[cut.code] ?? cut.code}). ${lost} Delete that last line by hand, then run the command again.`, 2);
    }
    throw error;
  }
}

export const appendEntry = (ctx, one) => {
  const file = queueFile(ctx);
  const lost = `The change was NOT queued.${one.command === 'finish' ? ` ${MERGE_STANDS}` : ''}`;
  return locked(ctx, file, async () => appendLine(file, `${JSON.stringify(one)}\n`, lost), lost);
};

function rewrite(file, entries) {
  const temp = `${file}.tmp-${process.pid}`;
  writeFileSync(temp, entries.map((one) => `${JSON.stringify(one)}\n`).join(''), { mode: 0o600 });
  renameSync(temp, file);
}

const waiting = (file) => existsSync(file) && statSync(file).size > 0;
const droppedFile = (file) => `${file.replace(/\.jsonl$/, '')}.dropped.jsonl`;
const refused = (one, error) => `dropped: ${what(one)}: ${error.message}${one.command === 'finish' && !error.message.includes(MERGE_STANDS) ? ` ${MERGE_STANDS}` : ''}`;

// An entry that the board refuses is kept, with the reason and the time: the text of a comment must not be lost. Throws when it cannot be kept.
function keep(ctx, file, one, error) {
  const kept = droppedFile(file);
  appendLine(kept, `${JSON.stringify({ ...one, reason: error.message, droppedAt: ctx.now().toISOString() })}\n`, 'The refused change could not be saved, so it stays in the queue.');
  return `${refused(one, error)} It is kept in ${kept}.`;
}

/**
 * Applies the entries one by one, in order. A board that is down stops it, keeping that entry and what follows; one that refuses (exit 1) drops that entry,
 * keeps it in a file of its own, and goes on. Anything else stops it too, with the entry kept. `{ report, stopped }`: what was done, and the error that stopped it.
 */
export async function replayQueue(ctx, apply) {
  const file = queueFile(ctx);
  if (!waiting(file)) return { report: [], stopped: null };
  const lost = 'The queue was not replayed, so the command did not run either.';
  return locked(ctx, file, async () => {
    const pending = readEntries(file);
    const report = [];
    let stopped = null;
    while (pending.length && !stopped) {
      try {
        try {
          await apply(pending[0], { replayed: true });
          report.push(`replayed: ${what(pending[0])}`);
        } catch (error) {
          if (!(error instanceof TrackerError) || error.code !== 1) throw error;
          // Kept before it is removed: a refused entry that could not be saved stays in the queue.
          report.push(keep(ctx, file, pending[0], error));
        }
        rewrite(file, pending.slice(1));
        pending.shift();
      } catch (error) {
        stopped = fileFailure(error, file, 'It could not be saved or removed from the queue, so the replay stopped and it stays there.');
      }
    }
    if (pending.length) report.push(`waiting: ${pending.length} queued change(s) still wait for the board`);
    return { report, stopped };
  }, lost);
}
