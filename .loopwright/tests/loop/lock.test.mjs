import { describe, it, expect, beforeEach } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { withLock } from '../../loop/lib/lock.mjs';

const COUNT = resolve(import.meta.dirname, 'fixtures/count.mjs');
let dir;
let lock;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lw-lock-'));
  lock = join(dir, 'x.lock');
});

const finished = (child) => new Promise((done) => child.on('exit', done));

describe('withLock', () => {
  it('keeps the count of processes that read, wait and write at the same moment', async () => {
    const counter = join(dir, 'counter');
    writeFileSync(counter, '0');
    const codes = await Promise.all(Array.from({ length: 6 }, () => finished(spawn(process.execPath, [COUNT, lock, counter]))));
    expect(codes).toEqual([0, 0, 0, 0, 0, 0]);
    expect(readFileSync(counter, 'utf8')).toBe('6');
    expect(existsSync(lock)).toBe(false);
  });

  it('gives back what the function gives, and lets go when it throws', async () => {
    expect(await withLock(lock, () => 7)).toBe(7);
    await expect(withLock(lock, () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(existsSync(lock)).toBe(false);
  });

  it('takes over a lock whose process is dead', async () => {
    const gone = spawnSync(process.execPath, ['-p', 'process.pid']);
    mkdirSync(lock);
    writeFileSync(join(lock, 'pid'), String(Number(gone.stdout)));
    expect(await withLock(lock, () => 'took it', { waitMs: 1000 })).toBe('took it');
  });

  it('takes over a lock that never got an owner, once it is older than the grace', async () => {
    mkdirSync(lock);
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    expect(await withLock(lock, () => 'took it', { waitMs: 1000, graceMs: 1000 })).toBe('took it');
  });

  it('gives up, and says where, when a live process holds it past the wait', async () => {
    mkdirSync(lock);
    writeFileSync(join(lock, 'pid'), String(process.pid));
    const started = Date.now();
    await expect(withLock(lock, () => 'never', { waitMs: 200 })).rejects.toThrow(`could not take the lock ${lock}`);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
