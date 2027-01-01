import { beforeAll, describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { RFC, SLOW, textOf, warm } from './ledger-support.mjs';
import { git } from './support.mjs';
import { END, EXITED, deadWorker, leaveWork, snapshot } from './worker-end-support.mjs';
import { SESSION, asLeader, later, listing, openedShop } from './worker-answer-support.mjs';
import { workerEvents } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const kills = (shop) => shop.fake.calls().filter(({ args }) => args[1] === 'kill');

describe('loop worker end, who may be ended', () => {
  it.each([
    ['one that works', { status: 'running', activity: 'working' }, 'd1 is working'],
    ['one that is silent and was not asked', { status: 'running', activity: 'waiting' }, 'd1 is silent'],
    ['one that waits for the person', { status: 'running', activity: 'waiting-approval' }, 'd1 is needs-person'],
  ])('refuses %s, and leaves the ledger, the settings and the worktree as they were', async (_name, row, said) => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    listing(shop, row);
    const before = snapshot(shop, textOf);
    const { code, out } = await asLeader(shop, END, { now: later(5) });
    expect(code).toBe(1);
    expect(out).toContain(said);
    expect(snapshot(shop, textOf)).toEqual(before);
    expect(kills(shop)).toEqual([]);
  });

  it('refuses a list that cannot be read, which is never ended', async () => {
    const shop = await openedShop();
    shop.fake.set({ listExit: 1, states: { [SESSION]: EXITED } });
    const before = snapshot(shop, textOf);
    expect((await asLeader(shop, END)).out).toContain('d1 is unknown');
    expect(snapshot(shop, textOf)).toEqual(before);
  });

  it('kills a lost one first, and records why', async () => {
    const shop = await openedShop();
    const end = deadWorker(shop);
    listing(shop, { status: 'lost', activity: 'working' });
    expect((await end()).code).toBe(0);
    expect(kills(shop).map(({ args }) => args)).toEqual([['session', 'kill', SESSION]]);
    expect(workerEvents(shop).at(-1)).toMatchObject({ state: 'ended', why: 'lost' });
  });
});

describe('loop worker end, who may be ended (2)', () => {
  it('kills one that stayed silent after it was asked, and records that it was silent twice', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    listing(shop, { status: 'running', activity: 'waiting' });
    await asLeader(shop, ['ask', 'd1', '--rfc', String(RFC)], { now: later(2) });
    expect((await asLeader(shop, END, { now: later(5) })).code).toBe(0);
    expect(kills(shop)).toHaveLength(1);
    expect(workerEvents(shop).at(-1)).toMatchObject({ state: 'ended', why: 'silent twice' });
  });

  it('changes nothing when agentop does not confirm the kill', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    listing(shop, { status: 'lost', activity: 'working' });
    shop.fake.set({ killExit: 1 });
    const before = snapshot(shop, textOf);
    const { code, out } = await asLeader(shop, END);
    expect(code).toBe(1);
    expect(out).toContain('did not confirm');
    expect(snapshot(shop, textOf)).toEqual(before);
  });

  it('refuses a HEAD that is not on the branch of the task, before it kills anything', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    git(shop.wt, 'checkout', '-q', '-b', 'elsewhere');
    listing(shop, { status: 'lost', activity: 'working' });
    const before = snapshot(shop, textOf);
    const { code, out } = await asLeader(shop, END);
    expect(code).toBe(1);
    expect(out).toContain('not on a branch of #61');
    expect(snapshot(shop, textOf)).toEqual(before);
    expect(kills(shop)).toEqual([]);
  });
});

describe('loop worker end, who may be ended (3)', () => {
  it('refuses a worktree that is half done, with the work and the settings where they were', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    listing(shop, EXITED);
    writeFileSync(git(shop.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'CHERRY_PICK_HEAD').trim(), `${git(shop.wt, 'rev-parse', 'HEAD').trim()}\n`);
    const before = snapshot(shop, textOf);
    const { code, out } = await asLeader(shop, END);
    expect(code).toBe(1);
    expect(out).toContain('half done');
    expect(snapshot(shop, textOf)).toEqual(before);
  });

  it('is a usage error with no dispatch, a dispatch that is not one, or no rfc', async () => {
    const shop = await openedShop();
    for (const argv of [['end', '--rfc', '12'], ['end', 'd1'], ['end', '../d1', '--rfc', '12']]) {
      expect(await asLeader(shop, argv)).toEqual({ code: 2, out: 'Usage: loop worker end <dispatch> --rfc <N> [--stopped <said>]' });
    }
  });
});
