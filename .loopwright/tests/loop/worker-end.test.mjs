import { beforeAll, describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SLOW, coderBrief, dispatchOf, eventsOf, reply, returns, warm } from './ledger-support.mjs';
import { git } from './support.mjs';
import { END, EXITED, deadWorker, treeAfterApply, treeNow } from './worker-end-support.mjs';
import { DONE, OUTCOMES, SESSION, asLeader, asWorker, listing, openedShop } from './worker-answer-support.mjs';
import { open, runOf, settingsOf, workerEvents } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const kills = (shop) => shop.fake.calls().filter(({ args }) => args[1] === 'kill');

describe('loop worker end, a worker that died with uncommitted work (A3)', () => {
  it('saves a patch that applies on the last commit, puts the worktree back, takes the settings out and records ended', async () => {
    const shop = await openedShop();
    const end = deadWorker(shop);
    const head = git(shop.wt, 'rev-parse', 'HEAD').trim();
    const lost = treeNow(shop.wt);
    const { code, out } = await end();
    const patch = join(runOf(shop), 'left.patch');
    expect(code).toBe(0);
    expect(out).toContain(`d1 ended: what it had not committed is in ${patch}`);
    expect(git(shop.wt, 'status', '--porcelain')).toBe('');
    expect(git(shop.wt, 'rev-parse', 'HEAD').trim()).toBe(head);
    expect(existsSync(settingsOf(shop))).toBe(false);
    expect(treeAfterApply(shop, head, patch)).toBe(lost);
    expect(workerEvents(shop).at(-1)).toMatchObject({ state: 'ended', session: SESSION, patch, head, why: 'ended' });
    expect(kills(shop)).toEqual([]);
  });

  it('is told to the next brief of the same work, which names the commits and the patch, and the patch gives the lost work back', async () => {
    const shop = await openedShop();
    const start = eventsOf(shop.root).find(({ type, id }) => type === 'dispatch' && id === 'd1').head;
    const end = deadWorker(shop);
    const lost = treeNow(shop.wt);
    await end();
    const head = git(shop.wt, 'rev-parse', 'HEAD').trim();
    const out = JSON.parse((await dispatchOf(shop.root, coderBrief(1), '--json')).out);
    const prompt = readFileSync(out.prompt, 'utf8');
    expect(prompt).toContain('d1 ended without an answer');
    expect(prompt).toContain(`Its commits ${start}..${head} are on the branch`);
    expect(prompt).toContain(join(runOf(shop), 'left.patch'));
    git(shop.wt, 'apply', join(runOf(shop), 'left.patch'));
    expect(treeNow(shop.wt)).toBe(lost);
  });
});

describe('loop worker end, a worker that died with uncommitted work (A3) (2)', () => {
  it('leaves no patch for a worktree that is clean, and says so', async () => {
    const shop = await openedShop();
    listing(shop, EXITED);
    const { code, out } = await asLeader(shop, END);
    expect(code).toBe(0);
    expect(out).toContain('d1 ended: nothing was left uncommitted');
    expect(existsSync(join(runOf(shop), 'left.patch'))).toBe(false);
    expect(workerEvents(shop).at(-1).patch).toBeUndefined();
  });

  it('leaves a settings file that a person made, and is not opened again afterwards', async () => {
    const shop = await openedShop();
    writeFileSync(settingsOf(shop), '{"theme":"mine"}');
    listing(shop, EXITED);
    expect((await asLeader(shop, END)).code).toBe(0);
    expect(readFileSync(settingsOf(shop), 'utf8')).toBe('{"theme":"mine"}');
    expect((await open(shop)).out).toContain('d1 is not open: it ended without an answer');
  });

  it('works from the folder that the worker event recorded, wherever the leader stands', async () => {
    const shop = await openedShop();
    const end = deadWorker(shop);
    const { code } = await end();
    expect(code).toBe(0);
    expect(git(shop.root, 'status', '--porcelain')).not.toContain('work.txt');
  });
});

describe('loop worker end, an answer after ended (A4)', () => {
  it('is refused by worker return and by ledger return, and no file is left', async () => {
    const shop = await openedShop();
    await deadWorker(shop)();
    const late = await asWorker(shop, ['return', 'd1', '--input', '-'], reply(OUTCOMES.done));
    expect(late.code).toBe(1);
    expect(late.out).toContain('d1 ended without an answer');
    expect(existsSync(join(runOf(shop), 'answer.md'))).toBe(false);
    const recorded = await returns(shop.root, 'd1', DONE);
    expect(recorded.code).toBe(1);
    expect(recorded.out).toMatch(/^REFUSED return: d1 ended without an answer/);
  });
});
