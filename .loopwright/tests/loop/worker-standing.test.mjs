/** A worker that the ledger has, and that the list of Agentistics may not: not confirmed as started, waiting for room, or back and not closed. `status` lists each with its way on. */
import { beforeAll, describe, it, expect } from 'vitest';
import { realpathSync } from 'node:fs';
import { RFC, SLOW, warm } from './ledger-support.mjs';
import { OUTCOMES, SESSION, asLeader, giveBack, leaderWith, later, openedShop, recordReturn } from './worker-answer-support.mjs';
import { open, openingWithNoRow, secondWorktree, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const STATUS = ['status', '--rfc', String(RFC)];
const WAIT = (...extra) => ['wait', '--rfc', String(RFC), ...extra];
const STEP = (command) => `&& node .loopwright/loop/cli.mjs ${command}`;
const NOT_CONFIRMED = 'its start was not confirmed, so open it again, and never make the dispatch again (it looks for its session first)';
const FOR_ROOM = 'it waits for room, so open it again later, and never make the dispatch again';

/** A clock that moves only when `wait` sleeps. */
function clock() {
  const slept = [];
  let now = later(5).getTime();
  return { slept, ctx: { clock: () => now, sleep: async (ms) => { now += ms; slept.push(ms); } } };
}

describe('loop worker status, a worker that was not confirmed as started', () => {
  it('is listed as opening, with the line that opens it again in its worktree', async () => {
    const shop = await workerShop();
    await openingWithNoRow(shop);
    const wt = realpathSync(shop.wt);
    expect(await asLeader(shop, STATUS, { now: later(5) })).toEqual({ code: 0, out: `d1 opening: ${NOT_CONFIRMED}: cd ${wt} ${STEP(`worker open d1 --rfc ${RFC}`)}` });
  });

  it('gives the same as JSON, with no session', async () => {
    const shop = await workerShop();
    await openingWithNoRow(shop);
    const { out } = await asLeader(shop, [...STATUS, '--json'], { now: later(5) });
    expect(JSON.parse(out)).toEqual([{ dispatch: 'd1', state: 'opening', next: `${NOT_CONFIRMED}: cd ${realpathSync(shop.wt)} ${STEP(`worker open d1 --rfc ${RFC}`)}` }]);
  });

  it('is listed no more once the dispatch was opened again', async () => {
    const shop = await workerShop();
    await openingWithNoRow(shop);
    expect((await open(shop, 'd1', { minutes: 5 })).code).toBe(0);
    expect((await asLeader(shop, STATUS, { now: later(6) })).out).toContain(`d1 working, session ${SESSION}`);
  });
});

describe('loop worker status, a dispatch that waits for room', () => {
  it('is listed as waiting, with the line that opens it again in its worktree', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'memory_budget' });
    await open(shop);
    expect((await asLeader(shop, STATUS, { now: later(5) })).out).toBe(`d1 waiting: ${FOR_ROOM}: cd ${realpathSync(shop.wt)} ${STEP(`worker open d1 --rfc ${RFC}`)}`);
  });
});

describe('loop worker wait, with workers that no wait can change', () => {
  it('comes back at once, and prints them, when they are all that is left', async () => {
    const shop = await workerShop();
    await openingWithNoRow(shop);
    const time = clock();
    const { code, out } = await leaderWith(shop, WAIT(), time.ctx);
    expect({ code, out: out.split(': ')[0] }).toEqual({ code: 0, out: 'd1 opening' });
    expect(time.slept).toEqual([]);
  });

  it('keeps waiting for the one that works, and prints both at the end', async () => {
    const shop = await openedShop({ steps: 2 });
    const other = secondWorktree(shop);
    shop.fake.set({ claude: 'memory_budget' });
    await open(shop, 'd2', { root: other });
    const time = clock();
    const { code, out } = await leaderWith(shop, WAIT('--timeout', '60'), time.ctx);
    expect(code).toBe(0);
    expect(time.slept.reduce((sum, ms) => sum + ms, 0)).toBe(60_000);
    expect(out.split('\n').map((line) => line.split(/[,:] /)[0])).toEqual(['d1 working', 'd2 waiting']);
  });
});

describe('loop worker status, a dispatch that came back and whose worker is not closed', () => {
  async function returned() {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    await recordReturn(shop);
    return shop;
  }

  it('is listed as returned, with the line that closes it, and wait does not come back for it', async () => {
    const shop = await returned();
    const line = `d1 returned, session ${SESSION}: it came back and its worker is not closed: cd ${shop.root} ${STEP(`worker close d1 --rfc ${RFC}`)}`;
    expect((await asLeader(shop, STATUS, { now: later(5) })).out).toBe(line);
    const time = clock();
    expect(await leaderWith(shop, WAIT(), time.ctx)).toEqual({ code: 0, out: line });
    expect(time.slept).toEqual([]);
  });

  it('is listed no more once it is closed', async () => {
    const shop = await returned();
    expect((await asLeader(shop, ['close', 'd1', '--rfc', String(RFC)])).code).toBe(0);
    expect((await asLeader(shop, STATUS)).out).toBe(`No worker is open for RFC ${RFC}.`);
  });

  it('is named by `worker end` without a null: it came back, so there is nothing to end', async () => {
    const { out } = await asLeader(await returned(), ['end', 'd1', '--rfc', String(RFC)]);
    expect(out).toContain('d1 is not open: it came back done');
    expect(out).not.toContain('null');
  });
});
