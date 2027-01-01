/** The line that `status` and `wait` print for each state ends in a command that works when it is copied whole, from any folder. */
import { beforeAll, describe, it, expect } from 'vitest';
import { existsSync, realpathSync } from 'node:fs';
import { runLoop } from '../../loop/cli.mjs';
import { exec } from '../../tracker/lib/context.mjs';
import { RFC, SLOW, warm } from './ledger-support.mjs';
import { OUTCOMES, asLeader, giveBack, later, listing, openedShop } from './worker-answer-support.mjs';

beforeAll(warm, SLOW);

const ROWS = {
  unknown: { status: 'external', activity: 'working' },
  silent: { status: 'running', activity: 'waiting' },
  ended: { status: 'exited', activity: 'exited' },
  lost: { status: 'lost', activity: 'working' },
};

/** The command at the end of a printed line, run as a person who copies it would: in the folder that it says, in this process. */
async function runLine(shop, line) {
  const found = /: cd (\S+) && node \.loopwright\/loop\/cli\.mjs (\S.*)$/.exec(line);
  expect(found, line).not.toBeNull();
  const [, dir, args] = found;
  expect(existsSync(dir)).toBe(true);
  let now = later(5).getTime();
  const ctx = { root: dir, home: shop.home, env: shop.env, exec, now: new Date(now), stdin: () => '', clock: () => now, sleep: async (ms) => { now += ms; } };
  return runLoop(args.split(' '), ctx);
}

const lineOf = async (shop) => (await asLeader(shop, ['status', '--rfc', String(RFC)], { now: later(5) })).out;

describe('the command at the end of each line', () => {
  it.each([
    ['unknown', 'd1 unknown', 'Agentistics could not be read'],
    ['silent', 'd1 asked', 'ask once for the answer'],
    ['ended', 'd1 ended', 'it is gone without an answer'],
    ['lost', 'd1 ended', 'Agentistics lost track of it'],
  ])('works for %s, and the prose comes before it', async (state, said, prose) => {
    const shop = await openedShop();
    listing(shop, ROWS[state]);
    const line = await lineOf(shop);
    expect(line.split(' cd ')[0]).toContain(prose);
    const { code, out } = await runLine(shop, line);
    expect(code, out).toBe(0);
    expect(out).toContain(said);
  });

  it('works for a worker that is working: it waits', async () => {
    const shop = await openedShop();
    const { code, out } = await runLine(shop, await lineOf(shop));
    expect({ code, head: out.split(',')[0] }).toEqual({ code: 0, head: 'd1 working' });
  });

});

describe('the command at the end of each line (2)', () => {
  it('works for a worker that answered: it records the return, in the worktree that has the answer', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    const line = await lineOf(shop);
    const wt = realpathSync(shop.wt);
    expect(line).toContain(`cd ${wt} && node .loopwright/loop/cli.mjs ledger return --dispatch d1 --input ${wt}/.loopwright/run/d1/answer.md --rfc ${RFC}`);
    const recorded = await runLine(shop, line);
    expect(recorded.code).toBe(0);
    expect(recorded.out).toMatch(/^recorded return of d1: done\nNOTE return: d1 still has a session/);
  });

  it('works for a worker that was asked and is silent again', async () => {
    const shop = await openedShop();
    listing(shop, ROWS.silent);
    await asLeader(shop, ['ask', 'd1', '--rfc', String(RFC)], { now: later(2) });
    const line = (await asLeader(shop, ['status', '--rfc', String(RFC)], { now: later(9) })).out;
    expect(line).toContain('silent twice, so it is ended');
    expect((await runLine(shop, line)).out).toContain('d1 ended');
  });

  it('has no command for a worker that waits for the person, who is never answered for', async () => {
    const shop = await openedShop();
    listing(shop, { status: 'running', activity: 'waiting-approval' });
    expect(await lineOf(shop)).not.toContain('cli.mjs');
  });
});
