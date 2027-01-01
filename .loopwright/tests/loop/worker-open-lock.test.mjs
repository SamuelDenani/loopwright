import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { SLOW, warm } from './ledger-support.mjs';
import { open, openProcess, runOf, settingsOf, starts, workerEvents, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const outcomes = (results) => results.map(({ code }) => code).sort();
const kept = (shop, id) => existsSync(join(runOf(shop, id), 'prompt.md')) && existsSync(join(runOf(shop, id), 'dispatch.json'));

describe('two dispatches opened at the same time in one worktree', () => {
  it('two coders: one session, and the other is refused', { timeout: 30_000 }, async () => {
    const shop = await workerShop({ steps: 2 });
    const results = await Promise.all([openProcess(shop, 'd1').done, openProcess(shop, 'd2').done]);
    expect(outcomes(results)).toEqual([0, 1]);
    expect(shop.fake.rows()).toHaveLength(1);
    expect(workerEvents(shop).map(({ state }) => state)).toEqual(['opening', 'opened']);
  });

  it('two reviewers: two sessions, and the files of both', { timeout: 30_000 }, async () => {
    const shop = await workerShop({ reviewers: 2 });
    const results = await Promise.all([openProcess(shop, 'd2').done, openProcess(shop, 'd3').done]);
    expect(outcomes(results)).toEqual([0, 0]);
    expect(new Set(results.map(({ out }) => out)).size).toBe(2);
    expect(shop.fake.rows()).toHaveLength(2);
    expect([kept(shop, 'd2'), kept(shop, 'd3'), existsSync(settingsOf(shop))]).toEqual([true, true, true]);
  });

  it('two reviewers, the second refused by agentop: the first keeps everything, and the second leaves nothing', async () => {
    const shop = await workerShop({ reviewers: 2 });
    expect((await open(shop, 'd2')).code).toBe(0);
    shop.fake.set({ claude: 'memory_budget' });
    expect((await open(shop, 'd3')).code).toBe(1);
    expect([kept(shop, 'd2'), existsSync(settingsOf(shop)), existsSync(runOf(shop, 'd3'))]).toEqual([true, true, false]);
    expect(starts(shop)).toHaveLength(2);
  });
});
