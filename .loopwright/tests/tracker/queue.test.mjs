import { describe, it, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { appendEntry, locked, queueFile, readEntries, replayQueue } from '../../tracker/lib/queue.mjs';
import { BoardDown, TrackerError } from '../../tracker/lib/errors.mjs';
import { cleanup, makeCtx } from './ctx.mjs';

afterEach(cleanup);

const queueCtx = (extra = {}) => ({ ...makeCtx(), exec: () => ({ status: 0, stdout: 'git@github.com:Own/Repo.git\n', stderr: '' }), ...extra });
const entry = (n, command = 'comment') => ({ at: '2026-01-01T00:00:00.000Z', command, ref: `s-${n}`, card: 't-1', piece: `s-${n}`, landing: null, args: { body: `text ${n}` } });
const lines = (ctx) => readFileSync(queueFile(ctx), 'utf8').split('\n').filter(Boolean);

// A process that is gone, so that its number is free and `kill -0` says so.
const deadPid = () => new Promise((resolve) => {
  const child = spawn(process.execPath, ['-e', '']);
  child.on('exit', () => resolve(child.pid));
});

describe('the queue file', () => {
  it('is named for the repository in lower case, and takes one full line per entry in order, readable by its owner alone', async () => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    await appendEntry(ctx, entry(2));
    expect(queueFile(ctx)).toBe(`${ctx.home}/.loopwright/tracker/queue/own--repo.jsonl`);
    expect(lines(ctx).map((line) => JSON.parse(line).ref)).toEqual(['s-1', 's-2']);
    expect(statSync(queueFile(ctx)).mode & 0o777).toBe(0o600);
    expect(existsSync(`${queueFile(ctx)}.lock`)).toBe(false);
  });

  it.each([
    ['text that is not JSON', 'oops'],
    ['JSON that is not an entry', '{"command":"comment"}'],
    ['a command that is not queued', JSON.stringify({ ...entry(2), command: 'start' })],
  ])('with %s on line 2: exit 2 with the path and the line, nothing replayed, nothing dropped', async (_name, bad) => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    writeFileSync(queueFile(ctx), `${lines(ctx)[0]}\n${bad}\n`, { flag: 'w' });
    const before = readFileSync(queueFile(ctx), 'utf8');
    const applied = [];
    const error = await replayQueue(ctx, async (one) => applied.push(one)).catch((e) => e);
    expect([error.code, error.message.includes(queueFile(ctx)), /line 2/.test(error.message), applied, readFileSync(queueFile(ctx), 'utf8')]).toEqual([2, true, true, [], before]);
    expect(() => readEntries(queueFile(ctx))).toThrow(TrackerError);
  });

  it('does not even look at the folder of the queue when nothing waits', async () => {
    const ctx = queueCtx();
    const done = await replayQueue(ctx, async () => { throw new Error('nothing to apply'); });
    expect([done, existsSync(`${ctx.home}/.loopwright/tracker`)]).toEqual([{ report: [], stopped: null }, false]);
  });
});

describe('replay', () => {
  it('applies the entries in order, rewrites the file after each, and leaves it empty', async () => {
    const ctx = queueCtx();
    for (const n of [1, 2, 3]) await appendEntry(ctx, entry(n));
    const during = [];
    const done = await replayQueue(ctx, async (one, options) => {
      during.push([one.ref, options.replayed, lines(ctx).map((line) => JSON.parse(line).ref)]);
    });
    expect(during).toEqual([['s-1', true, ['s-1', 's-2', 's-3']], ['s-2', true, ['s-2', 's-3']], ['s-3', true, ['s-3']]]);
    expect([done.stopped, done.report.length, lines(ctx)]).toEqual([null, 3, []]);
  });

  it('stops at the first entry that finds the board down, and keeps it and what follows untouched', async () => {
    const ctx = queueCtx();
    for (const n of [1, 2, 3]) await appendEntry(ctx, entry(n));
    const down = new BoardDown('down', { url: 'http://b', why: 'refused' });
    const done = await replayQueue(ctx, async (one) => { if (one.ref === 's-2') throw down; });
    expect([done.stopped, lines(ctx).map((line) => JSON.parse(line).ref)]).toEqual([down, ['s-2', 's-3']]);
  });

  it('drops an entry that the board refuses, says so, and goes on with the others', async () => {
    const ctx = queueCtx();
    for (const n of [1, 2, 3]) await appendEntry(ctx, entry(n));
    const applied = [];
    const done = await replayQueue(ctx, async (one) => {
      applied.push(one.ref);
      if (one.ref === 's-2') throw new TrackerError('The board does not know that task.', 1);
    });
    expect([applied, done.stopped, lines(ctx)]).toEqual([['s-1', 's-2', 's-3'], null, []]);
    expect(done.report.find((line) => line.includes('s-2'))).toMatch(/^dropped: comment s-2: The board does not know that task\. It is kept in .*\.dropped\.jsonl\.$/);
  });

  it('on a failure that is neither, keeps the entry and stops, so that nothing is lost', async () => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    const odd = new TrackerError('the config is wrong', 2);
    const done = await replayQueue(ctx, async () => { throw odd; });
    expect([done.stopped, lines(ctx).length]).toEqual([odd, 1]);
  });

});

describe('the lock', () => {
  it('is taken over when the process that held it is gone, and released afterwards', async () => {
    const ctx = queueCtx();
    await appendEntry(ctx, entry(1));
    writeFileSync(`${queueFile(ctx)}.lock`, `${await deadPid()}\n`);
    await appendEntry(ctx, entry(2));
    expect(lines(ctx).length).toBe(2);
    expect(existsSync(`${queueFile(ctx)}.lock`)).toBe(false);
  });

  it('is released when the work under it throws', async () => {
    const ctx = queueCtx();
    await expect(locked(ctx, queueFile(ctx), async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(existsSync(`${queueFile(ctx)}.lock`)).toBe(false);
  });

  it('held by a live process makes the caller give up with exit 2, naming the lock, the process and what to do, and leaves it alone', async () => {
    const ctx = queueCtx({ queueWaitMs: 150 });
    await appendEntry(ctx, entry(1));
    writeFileSync(`${queueFile(ctx)}.lock`, `${process.pid}\n`);
    const error = await appendEntry(ctx, entry(2)).catch((e) => e);
    expect([error.code, error.message.includes(`${queueFile(ctx)}.lock`), error.message.includes(String(process.pid)), /delete/i.test(error.message)]).toEqual([2, true, true, true]);
    expect([lines(ctx).length, existsSync(`${queueFile(ctx)}.lock`)]).toEqual([1, true]);
  });
});
