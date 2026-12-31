import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { maxParallel } from '../../loop/lib/parallel.mjs';
import { next, nextJson, shop, taskOf, tasksEvent } from './next-support.mjs';

const SIX = [1, 2, 3, 4, 5, 6].map((id) => taskOf(id, { paths: [`src/p${id}/**`] }));
const started = async (config) => (await nextJson(shop({ 12: [tasksEvent(SIX)] }, { config }))).start.length;

describe('loop.maxParallel (A2)', () => {
  it('is three with no config at all, and with a config that has no such key', async () => {
    expect(await started(undefined)).toBe(3);
    expect(await started({ sources: {} })).toBe(3);
    expect(await started({ loop: {} })).toBe(3);
  });

  it('is the number that the config gives', async () => {
    expect(await started({ loop: { maxParallel: 1 } })).toBe(1);
    expect(await started({ loop: { maxParallel: 5 } })).toBe(5);
  });

  it('refuses what is not a whole number from 1 up, and says so', async () => {
    for (const bad of [0, -1, 1.5, '3', null, true, [2]]) {
      const root = shop({ 12: [tasksEvent(SIX)] }, { config: { loop: { maxParallel: bad } } });
      expect(await next(root), JSON.stringify(bad)).toEqual({ code: 1, out: `REFUSED config: loop.maxParallel must be a whole number from 1 up, and it is ${JSON.stringify(bad)}` });
    }
  });

  it('refuses a loop that is not an object, as it refuses a bad maxParallel', async () => {
    for (const bad of [5, 'x', null, true, [3]]) {
      const root = shop({ 12: [tasksEvent(SIX)] }, { config: { loop: bad } });
      expect(await next(root), JSON.stringify(bad)).toEqual({ code: 1, out: `REFUSED config: loop must be an object, and it is ${JSON.stringify(bad)}` });
    }
  });

  it('is in the default config that a new install starts from', () => {
    const defaults = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../config.default.json'), 'utf8'));
    expect(maxParallel(defaults)).toEqual({ value: 3 });
    expect(defaults.loop).toEqual({ maxParallel: 3 });
  });
});
