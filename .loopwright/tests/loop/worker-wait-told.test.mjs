import { beforeAll, describe, it, expect } from 'vitest';
import { RFC, SLOW, warm } from './ledger-support.mjs';
import { AT, leaderWith, listing, openedShop } from './worker-answer-support.mjs';

beforeAll(warm, SLOW);

const WAIT = (...extra) => ['wait', '--rfc', String(RFC), ...extra];
const APPROVAL = { status: 'running', activity: 'waiting-approval' };

/** A clock that starts 5 minutes after the worker opened and moves only when `wait` sleeps; `doing` runs at the n-th sleep. */
function clockAt(doing = async () => {}) {
  const slept = [];
  let now = AT + 300_000;
  return { slept, ctx: { clock: () => now, sleep: async (ms) => { now += ms; slept.push(ms); await doing(slept.length); } } };
}
const total = (clock) => clock.slept.reduce((sum, ms) => sum + ms, 0);

describe('loop worker wait --told, for a worker that waits for the person who was told', () => {
  it('keeps waiting while it is in needs-person, up to the timeout', async () => {
    const shop = await openedShop();
    listing(shop, APPROVAL);
    const clock = clockAt();
    const { code, out } = await leaderWith(shop, WAIT('--timeout', '60', '--told', 'd1'), clock.ctx);
    expect(code).toBe(0);
    expect(out).toContain('d1 needs-person');
    expect(total(clock)).toBe(60_000);
  });

  it('comes back when it is in another state', async () => {
    const shop = await openedShop();
    listing(shop, APPROVAL);
    const clock = clockAt(async (n) => { if (n === 2) listing(shop, { status: 'exited', activity: 'exited' }); });
    expect((await leaderWith(shop, WAIT('--told', 'd1'), clock.ctx)).out).toContain('d1 ended');
    expect(total(clock)).toBe(16_000);
  });

  it.each([[[]], [['--told', 'd9']], [['--told', 'd9', '--told', 'd8']]])('comes back at once for a worker that the person was not told of, with %j', async (told) => {
    const shop = await openedShop();
    listing(shop, APPROVAL);
    const clock = clockAt();
    expect((await leaderWith(shop, WAIT(...told), clock.ctx)).out).toContain('d1 needs-person');
    expect(clock.slept).toEqual([]);
  });

  it('is repeatable', async () => {
    const shop = await openedShop();
    listing(shop, APPROVAL);
    const clock = clockAt();
    await leaderWith(shop, WAIT('--timeout', '10', '--told', 'd9', '--told', 'd1'), clock.ctx);
    expect(total(clock)).toBe(10_000);
  });

  it.each([[['--told']], [['--told', 'x']], [['--told', 'd1x']], [['--told', '../d1']]])('is a usage error for %j', async (told) => {
    const shop = await openedShop();
    expect(await leaderWith(shop, WAIT(...told), clockAt().ctx)).toEqual({ code: 2, out: 'Usage: loop worker wait --rfc <N> [--timeout <seconds>] [--told <dispatch>]' });
  });
});
