import { describe, it, expect, beforeEach } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { withLock } from '../../loop/lib/lock.mjs';

const COUNT = resolve(import.meta.dirname, 'fixtures/count.mjs');
let dir;
let lock;
let counter;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lw-lock-'));
  lock = join(dir, 'x.lock');
  counter = join(dir, 'counter');
  writeFileSync(counter, '0');
});

const finished = (child) => new Promise((done) => child.on('exit', done));
const counters = (n) => Promise.all(Array.from({ length: n }, () => finished(spawn(process.execPath, [COUNT, lock, counter]))));
const deadPid = () => Number(spawnSync(process.execPath, ['-p', 'process.pid']).stdout);

describe('withLock', () => {
  it('keeps the count of processes that read, wait and write at the same moment', { timeout: 30_000 }, async () => {
    expect(await counters(6)).toEqual(Array(6).fill(0));
    expect(readFileSync(counter, 'utf8')).toBe('6');
    expect(existsSync(lock)).toBe(false);
  });

  it('gives back what the function gives, and lets go when it throws', async () => {
    expect(await withLock(lock, () => 7)).toBe(7);
    await expect(withLock(lock, () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(existsSync(lock)).toBe(false);
  });

  it('writes the owner whole: the lock holds our pid while we hold it', async () => {
    await withLock(lock, () => expect(readFileSync(lock, 'utf8')).toBe(String(process.pid)));
  });

  it('gives up, and says who holds it, when a live process holds it past the wait', async () => {
    writeFileSync(lock, String(process.pid));
    const started = Date.now();
    await expect(withLock(lock, () => 'never', { waitMs: 200 })).rejects.toThrow(`could not take the lock ${lock} in 200 ms: pid ${process.pid} holds it`);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('a lock whose owner is dead', () => {
  it('is taken over', async () => {
    writeFileSync(lock, String(deadPid()));
    expect(await withLock(lock, () => 'took it', { waitMs: 1000 })).toBe('took it');
    expect(existsSync(`${lock}.takeover`)).toBe(false);
  });

  it('is taken over once, by twenty processes that wait for it, and no count is lost', { timeout: 30_000 }, async () => {
    writeFileSync(lock, String(deadPid()));
    expect(await counters(20)).toEqual(Array(20).fill(0));
    expect(readFileSync(counter, 'utf8')).toBe('20');
    expect([existsSync(lock), existsSync(`${lock}.takeover`)]).toEqual([false, false]);
  });

  it('ends the wait with both files named when the takeover was left by a dead process', async () => {
    const dead = deadPid();
    writeFileSync(lock, String(dead));
    writeFileSync(`${lock}.takeover`, String(dead));
    await expect(withLock(lock, () => 'never', { waitMs: 200 })).rejects.toThrow(new RegExp(`${lock}.*${lock}\\.takeover.*gone`));
    expect(readFileSync(lock, 'utf8')).toBe(String(dead));
  });

  it('is refused, naming the file, when it holds no pid: it is not a lock of ours', async () => {
    writeFileSync(lock, '');
    const started = Date.now();
    await expect(withLock(lock, () => 'never', { waitMs: 5000 })).rejects.toThrow(`${lock} is not a lock of ours`);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('waits and gives up when the takeover is held by a process that is running', async () => {
    writeFileSync(lock, String(process.pid));
    writeFileSync(`${lock}.takeover`, String(process.pid));
    await expect(withLock(lock, () => 'never', { waitMs: 100 })).rejects.toThrow(/takeover.*still running/);
    expect(readFileSync(lock, 'utf8')).toBe(String(process.pid));
  });
});
