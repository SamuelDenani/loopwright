import { beforeAll, describe, it, expect } from 'vitest';
import { RFC, SLOW, warm } from './ledger-support.mjs';
import { AT, OUTCOMES, asLeader, giveBack, leaderWith, listing, openedShop, recordReturn } from './worker-answer-support.mjs';

beforeAll(warm, SLOW);

const WAIT = (...extra) => ['wait', '--rfc', String(RFC), ...extra];
const lists = (shop) => shop.fake.calls().filter(({ args }) => args[1] === 'list').length;

/** A clock that starts `minutes` after the worker opened and moves only when `wait` sleeps; `doing` runs at the n-th sleep. */
function clockAt(minutes, doing = async () => {}) {
  const slept = [];
  let now = AT + minutes * 60_000;
  return { slept, at: () => now, ctx: { clock: () => now, sleep: async (ms) => { now += ms; slept.push(ms); await doing(slept.length); } } };
}
const total = (clock) => clock.slept.reduce((sum, ms) => sum + ms, 0);

describe('loop worker wait', () => {
  it('says so when no worker is open (the one that came back is closed), and sleeps for nothing', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    await recordReturn(shop);
    await asLeader(shop, ['close', 'd1', '--rfc', String(RFC)]);
    const clock = clockAt(5);
    expect(await leaderWith(shop, WAIT(), clock.ctx)).toEqual({ code: 0, out: `No worker is open for RFC ${RFC}.` });
    expect(clock.slept).toEqual([]);
  });

  it('waits to the timeout while the worker works, and prints the states with exit 0; answer files every 2 s, the list every 15 s', async () => {
    const shop = await openedShop();
    const clock = clockAt(5);
    const opening = lists(shop);
    const { code, out } = await leaderWith(shop, WAIT('--timeout', '60'), clock.ctx);
    expect({ code, out: out.split(': ')[0] }).toEqual({ code: 0, out: 'd1 working, session fake-1' });
    expect(clock.slept.every((ms) => ms === 2000)).toBe(true);
    expect(total(clock)).toBe(60_000);
    expect(lists(shop) - opening).toBe(4);
  });

  it('waits 540 seconds when no timeout is given', async () => {
    const shop = await openedShop();
    const clock = clockAt(5);
    await leaderWith(shop, WAIT(), clock.ctx);
    expect(total(clock)).toBe(540_000);
  });

  it('comes back as soon as an answer is in its file', async () => {
    const shop = await openedShop();
    const clock = clockAt(5, async (n) => { if (n === 3) await giveBack(shop, OUTCOMES.done); });
    const { code, out } = await leaderWith(shop, WAIT(), clock.ctx);
    expect(code).toBe(0);
    expect(out).toContain('d1 answered');
    expect(clock.slept).toHaveLength(3);
  });
});

describe('loop worker wait (2)', () => {
  it('comes back when the worker ends, at the next read of the list', async () => {
    const shop = await openedShop();
    const clock = clockAt(5, async (n) => { if (n === 2) listing(shop, { status: 'exited', activity: 'exited' }); });
    const { out } = await leaderWith(shop, WAIT(), clock.ctx);
    expect(out).toContain('d1 ended');
    expect(total(clock)).toBe(16_000);
  });

  it.each([
    ['silent', { status: 'running', activity: 'waiting' }, 'd1 silent'],
    ['waiting for the person', { status: 'running', activity: 'waiting-approval' }, 'd1 needs-person'],
    ['lost', { status: 'lost', activity: 'working' }, 'd1 lost'],
  ])('does not wait for a worker that is %s', async (_name, row, said) => {
    const shop = await openedShop();
    listing(shop, row);
    const clock = clockAt(5);
    expect((await leaderWith(shop, WAIT(), clock.ctx)).out).toContain(said);
    expect(clock.slept).toEqual([]);
  });

  it('keeps waiting while the list cannot be read, and never calls the worker dead', async () => {
    const shop = await openedShop();
    shop.fake.set({ listExit: 1, states: { 'fake-1': { status: 'exited', activity: 'exited' } } });
    const clock = clockAt(5);
    const { out } = await leaderWith(shop, WAIT('--timeout', '30'), clock.ctx);
    expect(out).toContain('d1 unknown');
    expect(total(clock)).toBe(30_000);
  });

  it.each([[['--timeout']], [['--timeout', 'soon']], [['--timeout', '-1']], [['--rfc', '12', 'd1']]])('is a usage error for %j', async (extra) => {
    const shop = await openedShop();
    const argv = extra[0] === '--rfc' ? ['wait', ...extra] : ['wait', '--rfc', '12', ...extra];
    expect(await asLeader(shop, argv)).toEqual({ code: 2, out: 'Usage: loop worker wait --rfc <N> [--timeout <seconds>] [--told <dispatch>]' });
  });
});
