import { beforeAll, describe, it, expect } from 'vitest';
import { RFC, SLOW, textOf, warm } from './ledger-support.mjs';
import { git } from './support.mjs';
import { END, leaveWork, snapshot } from './worker-end-support.mjs';
import { OUTCOMES, asLeader, giveBack, listing, openedShop } from './worker-answer-support.mjs';
import { workerEvents } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const STOPPED = (said) => [...END, '--stopped', said];
const calls = (shop, verb) => shop.fake.calls().filter(({ args }) => args[1] === verb).length;

describe('loop worker end --stopped, the word of the person for a worker that Agentistics cannot be asked about', () => {
  it('ends an unknown worker, saves what it left, and neither lists nor kills', async () => {
    const shop = await openedShop();
    const [listed, killed] = [calls(shop, 'list'), calls(shop, 'kill')];
    leaveWork(shop.wt);
    shop.fake.set({ listExit: 1 });
    const { code, out } = await asLeader(shop, STOPPED('I closed its window'));
    expect(code).toBe(0);
    expect(out).toContain('d1 ended');
    expect(workerEvents(shop).at(-1)).toMatchObject({ state: 'ended', why: 'stopped, the person said: I closed its window' });
    expect(git(shop.wt, 'status', '--porcelain')).toBe('');
    expect([calls(shop, 'list'), calls(shop, 'kill')]).toEqual([listed, killed]);
  });

  it('takes the word even when Agentistics says it works, because it does not ask', async () => {
    const shop = await openedShop();
    const listed = calls(shop, 'list');
    listing(shop, { status: 'running', activity: 'working' });
    expect((await asLeader(shop, STOPPED('it is dead'))).code).toBe(0);
    expect(calls(shop, 'list')).toBe(listed);
  });

  it('still refuses a worker that has an answer, with nothing changed', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    leaveWork(shop.wt);
    const before = snapshot(shop, textOf);
    const { code, out } = await asLeader(shop, STOPPED('it is dead'));
    expect(code).toBe(1);
    expect(out).toContain('d1 is answered');
    expect(snapshot(shop, textOf)).toEqual(before);
  });

});

describe('loop worker end --stopped, the words and the usage', () => {
  it('keeps the words as one line, cut short', async () => {
    const shop = await openedShop();
    await asLeader(shop, STOPPED(`gone\nINJECTED ${'y'.repeat(400)}`));
    const { why } = workerEvents(shop).at(-1);
    expect(why.includes('\n')).toBe(false);
    expect(why.length).toBeLessThan(200);
  });

  it.each([[['--stopped']], [['--stopped', '']], [['--stopped', '  ']]])('is a usage error for %j', async (more) => {
    const shop = await openedShop();
    expect(await asLeader(shop, ['end', 'd1', '--rfc', String(RFC), ...more])).toEqual({ code: 2, out: 'Usage: loop worker end <dispatch> --rfc <N> [--stopped <said>]' });
  });

  it('is what a refusal of an unknown worker points to', async () => {
    const shop = await openedShop();
    shop.fake.set({ listExit: 1 });
    expect((await asLeader(shop, END)).out).toContain('--stopped');
  });
});
