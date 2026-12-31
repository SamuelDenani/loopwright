import { realpathSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { beforeAll, describe, it, expect } from 'vitest';
import { SLOW, warm } from './ledger-support.mjs';
import { addRow, clean, open, openProcess, secondWorktree, starts, workerEvents, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const states = (shop) => workerEvents(shop).map(({ state }) => state);

async function until(test) {
  for (let waited = 0; !test() && waited < 10_000; waited += 25) await sleep(25);
  expect(test()).toBe(true);
}

describe('a process killed between the row and the answer (A5)', () => {
  it('leaves one session, and the next call writes opened for it, once', { timeout: 30_000 }, async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'hang', hangMs: 3000 });
    const { child, done } = openProcess(shop);
    await until(() => shop.fake.rows().length === 1);
    child.kill('SIGKILL');
    expect((await done).signal).toBe('SIGKILL');
    expect(states(shop)).toEqual(['opening']);
    shop.fake.set({ claude: 'ok' });
    expect(await open(shop)).toEqual({ code: 0, out: 'd1 opened as session fake-1' });
    expect(shop.fake.rows()).toHaveLength(1);
    expect(starts(shop)).toHaveLength(1);
    expect(states(shop)).toEqual(['opening', 'opened']);
    expect(workerEvents(shop)[1]).toMatchObject({ session: 'fake-1', cwd: realpathSync(shop.wt) });
  });
});

describe('an opening that has no row', () => {
  it('under three minutes old: exit 1, says it may still be starting, and opens nothing', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'stderr-only' });
    const first = await open(shop);
    expect(first.code).toBe(1);
    expect(first.out).toContain('run it again');
    expect(states(shop)).toEqual(['opening']);
    shop.fake.set({ claude: 'ok' });
    const { code, out } = await open(shop, 'd1', { minutes: 1 });
    expect(code).toBe(1);
    expect(out).toContain('may still be starting');
    expect(starts(shop)).toHaveLength(1);
  });

  it('three minutes old or more: opens again, and keeps the files it found', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'stderr-only' });
    await open(shop);
    shop.fake.set({ claude: 'ok' });
    expect(await open(shop, 'd1', { minutes: 4 })).toEqual({ code: 0, out: 'd1 opened as session fake-1' });
    expect(states(shop)).toEqual(['opening', 'opening', 'opened']);
    expect(clean(shop)).toBe(false);
  });
});

describe('recovery of an opening', () => {
  // The one thing that is not like d1 in each row: its label, or its folder.
  it.each([
    ['d11 is not d1', (shop) => ({ label: 'Vera · coder · #61 step 1 · d11', cwd: shop.wt })],
    ['another folder is not this one', (shop) => ({ label: 'Vera · coder · #61 step 1 · d1', cwd: shop.root })],
  ])('%s: the row is not taken, and a later call opens its own session', async (_name, row) => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'stderr-only' });
    await open(shop);
    addRow(shop, { id: 'other-1', ...row(shop) });
    shop.fake.set({ claude: 'ok' });
    expect((await open(shop, 'd1', { minutes: 1 })).out).toContain('may still be starting');
    expect(await open(shop, 'd1', { minutes: 4 })).toEqual({ code: 0, out: 'd1 opened as session fake-2' });
  });

  it('looks in the folder that the ledger recorded, and refuses to open it from another worktree', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'stderr-only' });
    await open(shop);
    shop.fake.set({ claude: 'ok' });
    const { code, out } = await open(shop, 'd1', { minutes: 10, root: secondWorktree(shop) });
    expect(code).toBe(1);
    expect(out).toContain('is being opened from');
    expect(starts(shop)).toHaveLength(1);
  });

  it('counts a clock that went back as young, and says so', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'stderr-only' });
    await open(shop);
    shop.fake.set({ claude: 'ok' });
    const { code, out } = await open(shop, 'd1', { minutes: -30 });
    expect(code).toBe(1);
    expect(out).toContain('the clock went back');
  });
});

describe('two opens of one dispatch at the same time', () => {
  it('start one session, and both say its id', { timeout: 30_000 }, async () => {
    const shop = await workerShop();
    const results = await Promise.all([openProcess(shop).done, openProcess(shop).done]);
    expect(results.map(({ code, out }) => ({ code, out }))).toEqual(Array(2).fill({ code: 0, out: 'd1 opened as session fake-1' }));
    expect(shop.fake.rows()).toHaveLength(1);
    expect(states(shop)).toEqual(['opening', 'opened']);
  });
});
