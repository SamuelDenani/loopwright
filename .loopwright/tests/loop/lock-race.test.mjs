import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { withLock } from '../../loop/lib/lock.mjs';

// Runs just before a file is linked into place: where another process can get in between two steps of ours.
const between = vi.hoisted(() => ({ run: null }));
vi.mock('node:fs', async (importActual) => {
  const real = await importActual();
  return { ...real, linkSync: (from, to) => { between.run?.(to); return real.linkSync(from, to); } };
});

let lock;
beforeEach(() => {
  lock = join(mkdtempSync(join(tmpdir(), 'lw-race-')), 'x.lock');
  between.run = null;
});

describe('the takeover of a dead owner', () => {
  it('does not remove a lock that another process took after the dead pid was read', async () => {
    writeFileSync(lock, String(Number(spawnSync(process.execPath, ['-p', 'process.pid']).stdout)));
    between.run = (to) => {
      if (to !== `${lock}.takeover`) return;
      between.run = null;
      rmSync(lock);
      writeFileSync(lock, String(process.pid));
    };
    await expect(withLock(lock, () => 'it took a lock that was not abandoned', { waitMs: 300 })).rejects.toThrow(`pid ${process.pid} holds it`);
    expect(readFileSync(lock, 'utf8')).toBe(String(process.pid));
  });
});
