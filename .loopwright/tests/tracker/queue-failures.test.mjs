import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appendEntry, locked, queueFile, replayQueue } from '../../tracker/lib/queue.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';
import { cleanup, makeCtx } from './ctx.mjs';

afterEach(cleanup);

const queueCtx = (extra = {}) => ({ ...makeCtx(), now: () => new Date('2026-02-03T04:05:06Z'), exec: () => ({ status: 0, stdout: 'git@github.com:Own/Repo.git\n', stderr: '' }), ...extra });
const entry = (n, command = 'comment') => ({ at: '2026-01-01T00:00:00.000Z', command, ref: `s-${n}`, card: 't-1', piece: `s-${n}`, landing: null, args: { body: `text ${n}`, pr: 9 } });
const lines = (file) => readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));

describe('a queue that cannot be written', () => {
  it.each([['comment', false], ['finish', true]])('says that the %s was NOT queued, names the folder, and says the merge stands only for finish (%s)', async (command, stands) => {
    const ctx = queueCtx();
    chmodSync(ctx.home, 0o500);
    try {
      const error = await appendEntry(ctx, entry(1, command)).catch((e) => e);
      expect(error).toBeInstanceOf(TrackerError);
      expect([error.code, error.message.includes(ctx.home), /NOT queued/.test(error.message), /merge stands/i.test(error.message), /EACCES|EFBIG|ENOSPC/.test(error.message)]).toEqual([2, true, true, stands, false]);
    } finally {
      chmodSync(ctx.home, 0o700);
    }
  });

  it('with the lock held too long also says the change was NOT queued', async () => {
    const ctx = queueCtx({ queueWaitMs: 100 });
    mkdirSync(`${queueFile(ctx)}/..`, { recursive: true });
    writeFileSync(`${queueFile(ctx)}.lock`, `${process.pid}\n`);
    const error = await appendEntry(ctx, entry(1)).catch((e) => e);
    expect([error.code, /NOT queued/.test(error.message), error.message.includes(`${queueFile(ctx)}.lock`)]).toEqual([2, true, true]);
  });
});

describe('a file that would grow too large', () => {
  it('leaves the queue exactly as it was, with no half line and no lock, and says the change was NOT queued', () => {
    const ctx = queueCtx();
    execFileSync('git', ['init', '-q'], { cwd: ctx.root });
    execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:Own/Repo.git'], { cwd: ctx.root });
    const options = JSON.stringify({ mode: 'big', root: ctx.root, home: ctx.home, count: 0, size: 6000 });
    // ulimit -f counts blocks of 512 bytes: 4 of them hold the small entry and cut the big one half way.
    const out = execFileSync('sh', ['-c', `ulimit -f 4; exec "${process.execPath}" "${join(import.meta.dirname, 'queue-worker.mjs')}" '${options}'`], { encoding: 'utf8', env: { PATH: process.env.PATH } });
    const { failed } = JSON.parse(out);
    const file = queueFile(ctx);
    expect([failed.code, /NOT queued/.test(failed.message), /EFBIG/.test(failed.message), lines(file).map((one) => one.args.body), existsSync(`${file}.lock`)]).toEqual([2, true, false, ['small'], false]);
    expect(readFileSync(file, 'utf8').endsWith('\n')).toBe(true);
  });
});

describe('a queue file that cannot be written to, but did not grow', () => {
  const noAdvice = (message) => /delete that last line|half a line/i.test(message);

  it.each([['comment', false], ['finish', true]])('for a %s says it was NOT queued (merge stands: %s), names the file, and does not tell anybody to delete a line', async (command, stands) => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    const file = queueFile(ctx);
    const before = readFileSync(file, 'utf8');
    chmodSync(file, 0o400);
    const error = await appendEntry(ctx, entry(2, command)).catch((e) => e);
    chmodSync(file, 0o600);
    expect([error.code, error.message.includes(file), /NOT queued/.test(error.message), /merge stands/i.test(error.message), noAdvice(error.message), readFileSync(file, 'utf8')]).toEqual([2, true, true, stands, false, before]);
  });

  it('on replay, a refused entry that cannot be kept stays in the queue, the file that failed is named, and nobody is told to delete a line', async () => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    const kept = `${queueFile(ctx).replace(/\.jsonl$/, '')}.dropped.jsonl`;
    writeFileSync(kept, '', { mode: 0o400 });
    const done = await replayQueue(ctx, async () => { throw new TrackerError('Nope.', 1); });
    expect([done.stopped?.code, done.stopped?.message.includes(kept), noAdvice(done.stopped?.message), lines(queueFile(ctx)).length]).toEqual([2, true, false, 1]);
  });
});

describe('a lock that is not ours any more', () => {
  it('is left alone by the release: it holds somebody else\'s pid', async () => {
    const ctx = queueCtx();
    const file = queueFile(ctx);
    await locked(ctx, file, async () => writeFileSync(`${file}.lock`, '1\n'));
    expect(readFileSync(`${file}.lock`, 'utf8')).toBe('1\n');
  });
});

describe('an entry that the board refuses', () => {
  const refuse = (message) => async () => { throw new TrackerError(message, 1); };

  it('is kept, with the reason and the time, in a file beside the queue that the report names', async () => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    await appendEntry(ctx, entry(2));
    const done = await replayQueue(ctx, async (one) => { if (one.ref === 's-1') await refuse('The board does not know that task.')(); });
    const kept = `${queueFile(ctx).replace(/\.jsonl$/, '')}.dropped.jsonl`;
    expect(lines(kept)).toEqual([{ ...entry(1), reason: 'The board does not know that task.', droppedAt: '2026-02-03T04:05:06.000Z' }]);
    expect(done.report[0]).toContain(kept);
    expect([done.stopped, readFileSync(queueFile(ctx), 'utf8')]).toEqual([null, '']);
  });

  it('stays in the queue, and the replay stops, when the file for it cannot be written', async () => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    await appendEntry(ctx, entry(2));
    const kept = `${queueFile(ctx).replace(/\.jsonl$/, '')}.dropped.jsonl`;
    mkdirSync(kept);
    const done = await replayQueue(ctx, refuse('Nope.'));
    expect([done.stopped?.code, done.stopped?.message.includes(kept), lines(queueFile(ctx)).map((one) => one.ref)]).toEqual([2, true, ['s-1', 's-2']]);
  });
});

describe('a queue that cannot be rewritten', () => {
  it('stops the replay with a message that names the file, and keeps what was done in the report', async () => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    mkdirSync(`${queueFile(ctx)}.tmp-${process.pid}`);
    const done = await replayQueue(ctx, async () => undefined);
    expect([done.stopped?.code, done.stopped?.message.includes(queueFile(ctx)), done.report[0], existsSync(`${queueFile(ctx)}.lock`)]).toEqual([2, true, 'replayed: comment s-1', false]);
  });
});
