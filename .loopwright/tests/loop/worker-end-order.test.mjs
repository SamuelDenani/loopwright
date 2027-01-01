import { beforeAll, describe, it, expect } from 'vitest';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RFC, SLOW, coderBrief, dispatchOf, ledgerFile, textOf, warm } from './ledger-support.mjs';
import { git } from './support.mjs';
import { exec } from '../../tracker/lib/context.mjs';
import { END, EXITED, leaveWork, snapshot } from './worker-end-support.mjs';
import { DONE, OUTCOMES, answerOf, asLeader, giveBack, leaderWith, listing, openedShop } from './worker-answer-support.mjs';
import { open, runOf, workerEvents, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const LOST = { status: 'lost', activity: 'working' };
const kills = (shop) => shop.fake.calls().filter(({ args }) => args[1] === 'kill');
/** `loop worker end` as the leader runs it, with `after` called right after agentop was asked to kill. */
const endWith = (shop, after) => leaderWith(shop, END, { exec: (command, args, options) => {
  const result = exec(command, args, options);
  if (args[1] === 'kill') after();
  return result;
} });

describe('loop worker end, what is checked before it kills', () => {
  it('leaves everything as it was, and kills nothing, when a nested repository would stop the save', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    mkdirSync(join(shop.wt, 'inner'));
    git(join(shop.wt, 'inner'), 'init', '-q');
    listing(shop, LOST);
    const before = snapshot(shop, textOf);
    const { code, out } = await asLeader(shop, END);
    expect(code).toBe(1);
    expect(out).toContain('inner/ ');
    expect(kills(shop)).toEqual([]);
    expect(snapshot(shop, textOf)).toEqual(before);
  });

  it('leaves everything as it was, and kills nothing, when a merge is half done', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    writeFileSync(git(shop.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'MERGE_HEAD').trim(), `${git(shop.wt, 'rev-parse', 'HEAD').trim()}\n`);
    listing(shop, LOST);
    const before = snapshot(shop, textOf);
    expect((await asLeader(shop, END)).out).toContain('half done');
    expect(kills(shop)).toEqual([]);
    expect(snapshot(shop, textOf)).toEqual(before);
  });
});

describe('loop worker end, what happens after it killed', () => {
  it('refuses, with the answered step, an answer that was handed in while it was killed, and resets nothing', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    const answer = readFileSync(answerOf(shop), 'utf8');
    rmSync(answerOf(shop));
    leaveWork(shop.wt);
    listing(shop, LOST);
    const before = snapshot(shop, textOf);
    const { code, out } = await endWith(shop, () => writeFileSync(answerOf(shop), answer));
    expect(code).toBe(1);
    expect(out).toContain('d1 has an answer');
    expect(out).toContain('ledger return --dispatch d1');
    expect(snapshot(shop, textOf)).toEqual(before);
    expect(workerEvents(shop).at(-1).state).toBe('opened');
  });

  it('says what happened when the ledger no longer has the dispatch open, and writes no worker line', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    listing(shop, LOST);
    const back = { type: 'return', at: '2026-01-02T03:04:06.000Z', dispatch: 'd1', answer: DONE, head: git(shop.wt, 'rev-parse', 'HEAD').trim() };
    const { code, out } = await endWith(shop, () => appendFileSync(ledgerFile(shop.root), `${JSON.stringify(back)}\n`));
    expect(code).toBe(1);
    expect(out).toContain('d1 is not open any more');
    expect(out).toContain(join(runOf(shop), 'left.patch'));
    expect(workerEvents(shop).at(-1).state).toBe('opened');
    expect(git(shop.wt, 'status', '--porcelain')).toBe('');
  });
});

describe('loop worker end, a crash and another worker', () => {
  it('names the patch of the earlier call when nothing is left uncommitted, so the next brief names it too', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    listing(shop, EXITED);
    const file = ledgerFile(shop.root);
    const before = readFileSync(file, 'utf8');
    await asLeader(shop, END);
    writeFileSync(file, before);
    const { code, out } = await asLeader(shop, END);
    const patch = join(runOf(shop), 'left.patch');
    expect(code).toBe(0);
    expect(out).toContain(patch);
    expect(workerEvents(shop).at(-1)).toMatchObject({ state: 'ended', patch });
    expect(existsSync(join(runOf(shop), 'left.2.patch'))).toBe(false);
  });

  it('is refused while another worker of a dispatch that is open shares the worktree, with nothing changed', async () => {
    const shop = await workerShop({ reviewers: 2 });
    await open(shop, 'd2');
    await open(shop, 'd3');
    leaveWork(shop.wt);
    listing(shop, EXITED);
    const before = snapshot(shop, textOf);
    const { code, out } = await asLeader(shop, ['end', 'd2', '--rfc', String(RFC)]);
    expect(code).toBe(1);
    expect(out).toMatch(/d3.*wait for it/);
    expect(snapshot(shop, textOf)).toEqual(before);
  });
});

describe('loop worker end, a worktree that is gone', () => {
  it('records ended with nothing saved, says so, and the next brief says what it cannot know', async () => {
    const shop = await openedShop();
    listing(shop, EXITED);
    git(shop.root, 'worktree', 'remove', '--force', shop.wt);
    const { code, out } = await asLeader(shop, END);
    expect(code).toBe(0);
    expect(out).toContain('worktree was gone');
    const event = workerEvents(shop).at(-1);
    expect(event).toMatchObject({ state: 'ended' });
    expect(event.patch).toBeUndefined();
    expect(event.head).toBeUndefined();
    const brief = JSON.parse((await dispatchOf(shop.root, coderBrief(1), '--json')).out);
    expect(readFileSync(brief.prompt, 'utf8')).toContain('worktree was gone');
  });
});
