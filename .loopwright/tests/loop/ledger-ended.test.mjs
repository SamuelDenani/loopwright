import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SLOW, coderBrief, dispatchOf, ledger, registered, returns, status, textOf, warm } from './ledger-support.mjs';
import { callLoop } from './support.mjs';
import { CODER_DONE, endedLine, endedShop, outShop } from './worker-ended-support.mjs';

beforeAll(warm, SLOW);

const RULING = (dispatch) => ({ question: 'Why did two workers end on step 1?', decision: 'Try a smaller step.', by: 'author', costIfWrong: 'One more lost worker.', dispatch });

describe('a dispatch that ended without an answer', () => {
  it('is no longer open: the task has nothing running, and loop status says it ended without an answer', async () => {
    const root = await outShop();
    endedLine(root, 'd1');
    const view = await status(root);
    expect(view.tasks[0].open).toEqual([]);
    expect(view.tasks[0].stopped).toBe('d1 coder, step 1: ended without an answer');
    expect((await callLoop(['status', '--rfc', '12'], { root })).out).toContain('d1 ended without an answer');
  });

  it('is not returned late: ledger return refuses it, and writes nothing', async () => {
    const root = await outShop();
    endedLine(root, 'd1');
    const before = textOf(root);
    const { code, out } = await returns(root, 'd1', CODER_DONE);
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED return: d1 ended without an answer/);
    expect(textOf(root)).toBe(before);
  });

  it('lets the same work be dispatched again with no reason, since nothing is out', async () => {
    const root = await outShop();
    endedLine(root, 'd1');
    expect((await dispatchOf(root, coderBrief(1))).code).toBe(0);
  });

  it('is told to the next dispatch of the same work, with its commits and its patch, and to no other work', async () => {
    const root = await outShop();
    endedLine(root, 'd1', { patch: '/runs/d1/left.patch', head: 'abc1234' });
    const out = JSON.parse((await dispatchOf(root, coderBrief(1), '--json')).out);
    const prompt = readFileSync(out.prompt, 'utf8');
    expect(prompt).toContain('d1 ended without an answer');
    expect(prompt).toMatch(/commits [0-9a-f]{40}\.\.abc1234/);
    expect(prompt).toContain('/runs/d1/left.patch');
    expect(prompt).toContain('take only what holds');
    const other = JSON.parse((await dispatchOf(root, coderBrief(2), '--json')).out);
    expect(readFileSync(other.prompt, 'utf8')).not.toContain('ended without an answer');
  });
});

describe('a dispatch that ended without an answer (2)', () => {
  it('says there was nothing uncommitted when the patch is none', async () => {
    const root = await outShop();
    endedLine(root, 'd1', { patch: undefined });
    const prompt = readFileSync(JSON.parse((await dispatchOf(root, coderBrief(1), '--json')).out).prompt, 'utf8');
    expect(prompt).toContain('Nothing was left uncommitted');
  });

  it('is told once it came back: a dispatch that returned after ends the block', async () => {
    const root = await outShop();
    endedLine(root, 'd1');
    await dispatchOf(root, coderBrief(1));
    expect((await returns(root, 'd2', CODER_DONE)).code).toBe(0);
    const prompt = readFileSync(JSON.parse((await dispatchOf(root, coderBrief(1), '--reason', 'again', '--json')).out).prompt, 'utf8');
    expect(prompt).not.toContain('ended without an answer');
  });
});

describe('two dispatches that ended on the same work', () => {
  it('refuse a third until the author has ruled on the last one', async () => {
    const root = await endedShop(2);
    const before = textOf(root);
    const { code, out } = await dispatchOf(root, coderBrief(1), '--reason', 'once more');
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED dispatch: d1 and d2 ended without an answer on this work: .*ruling by the author that names d2/);
    expect(textOf(root)).toBe(before);
  });

  it('are answered by a ruling of the author that names the last one, and not by one that names the first or is by the coordinator', async () => {
    const root = await endedShop(2);
    await ledger(root, 'ruling', RULING('d1'));
    await ledger(root, 'ruling', { ...RULING('d2'), by: 'coordinator' });
    expect((await dispatchOf(root, coderBrief(1))).code).toBe(1);
    expect((await ledger(root, 'ruling', RULING('d2'))).code).toBe(0);
    expect((await dispatchOf(root, coderBrief(1))).code).toBe(0);
  });

  it('are two only with no return between them', async () => {
    const root = await outShop();
    endedLine(root, 'd1');
    await dispatchOf(root, coderBrief(1));
    await returns(root, 'd2', CODER_DONE);
    await dispatchOf(root, coderBrief(1), '--reason', 'again');
    endedLine(root, 'd3');
    expect((await dispatchOf(root, coderBrief(1), '--reason', 'once more')).code).toBe(0);
  });
});

describe('a ledger with no worker that ended', () => {
  it('reads as it did: the rounds have no ended field', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    expect(JSON.stringify((await status(root)).tasks[0].rounds)).not.toContain('ended');
  });
});
