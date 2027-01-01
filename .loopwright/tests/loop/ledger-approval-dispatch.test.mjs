import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { briefOf, onboarded } from './brief-support.mjs';
import { callLoop } from './support.mjs';
import { LEDGER, written } from './ledger-written.mjs';
import { A1, RFC, SLOW, approve, reply, reviewDone, coderBrief, dispatchOf, eventsOf, ledger, ledgerFile, taskOf, textOf, warm } from './ledger-support.mjs';

beforeAll(warm, SLOW);

const NOTE = 'a person approves it as it is now by typing /execute-issue on it. Record that, or the words of whoever decided the change, with loop ledger approval. With neither, it waits for the person';
const NONE = `REFUSED dispatch: task #61 has no approval on this ledger: ${NOTE}`;
const CHANGED = `REFUSED dispatch: the text of task #61 changed after it was approved by octocat (2026-01-02T03:04:05.000Z): ${NOTE}`;
const prompts = (root) => join(dirname(ledgerFile(root)), 'rfc-12');
const filesOf = (root) => (existsSync(prompts(root)) ? readdirSync(prompts(root)) : []);
const register = (root, task) => ledger(root, 'tasks', { base: 'main', tasks: [task] });

/** What a dispatch said, and whether the ledger and the prompt folder are as they were. */
async function tried(root, brief) {
  const was = JSON.stringify([textOf(root), filesOf(root)]);
  const { code, out } = await dispatchOf(root, brief);
  return { code, out, untouched: JSON.stringify([textOf(root), filesOf(root)]) === was };
}

/** A shop with task 61 registered, and approved when `approved`. */
async function shop(approved, task = taskOf(61, { text: 'Goal.' })) {
  const root = await onboarded();
  await register(root, task);
  if (approved) expect((await approve(root)).code).toBe(0);
  return root;
}

describe('a dispatch of a task that has no approval', () => {
  it.each([['coder', coderBrief()], ['planner', briefOf('planner')], ['investigator', briefOf('investigator')]])('is refused for a %s, and leaves no line and no prompt file', async (_, brief) => {
    expect(await tried(await shop(false), brief)).toEqual({ code: 1, out: NONE, untouched: true });
  });

  it('shows beside the gaps of a brief that is not whole', async () => {
    const { out } = await tried(await shop(false), briefOf('coder', { paths: ['src/generated/api.ts'] }));
    expect(out.split('\n')).toEqual([expect.stringMatching(/^REFUSED brief: .*off limits/), NONE]);
  });

  it('is let through once a person approved it, whoever approved it', async () => {
    const root = await shop(false);
    await approve(root, 61, { by: 'agent', who: 'coordinator', where: 'the person told me to approve them all' });
    expect((await dispatchOf(root, coderBrief())).code).toBe(0);
  });
});

describe('a dispatch of a task that changed after it was approved', () => {
  it.each([
    ['title', { title: 'Another title' }], ['paths', { paths: ['src/checkout/place.ts'] }],
    ['criteria', { criteria: [{ ...A1, effect: 'The total drops by half of its value' }] }], ['text', { text: 'Goal, changed.' }],
  ])('is refused when its %s changed, and leaves the ledger and the prompts as they were', async (_, change) => {
    const root = await shop(true);
    expect((await register(root, taskOf(61, { text: 'Goal.', ...change }))).code).toBe(0);
    expect(await tried(root, coderBrief(1, { criteria: [A1] }))).toEqual({ code: 1, out: CHANGED, untouched: true });
  });

  it('is let through when only its blockers or its labels changed, and again once it is approved as it is now', async () => {
    const root = await shop(true);
    await ledger(root, 'tasks', { base: 'main', tasks: [taskOf(60), taskOf(61, { text: 'Goal.', labels: ['ops'], blockedBy: [60] })] });
    expect((await dispatchOf(root, coderBrief())).code).toBe(0);
    await register(root, taskOf(61, { text: 'Goal, changed.' }));
    expect((await dispatchOf(root, coderBrief(2))).out).toBe(CHANGED);
    await approve(root, 61, { who: 'hubot' });
    expect((await dispatchOf(root, coderBrief(2))).code).toBe(0);
  });

  it('is let through by the command that the person typed, with no other words, and only for the text that it covered', async () => {
    const root = await shop(true);
    const typed = { where: '/execute-issue 61' };
    await register(root, taskOf(61, { text: 'Goal, changed.' }));
    expect((await approve(root, 61, typed)).code).toBe(0);
    expect((await dispatchOf(root, coderBrief())).code).toBe(0);
    expect(eventsOf(root).findLast(({ type }) => type === 'approval')).toMatchObject({ by: 'person', who: 'octocat', where: '/execute-issue 61' });
    await register(root, taskOf(61, { text: 'Goal, changed again.' }));
    expect((await dispatchOf(root, coderBrief(2))).out).toContain(`approved by octocat`);
  });

  it('says who approved the last text, since only the last approval counts', async () => {
    const root = await shop(true);
    await approve(root, 61, { who: 'hubot' });
    await register(root, taskOf(61, { text: 'Other.' }));
    expect((await dispatchOf(root, coderBrief())).out).toContain('approved by hubot');
  });

  it('is refused when the set was sent again with no text, which says nothing of what was approved', async () => {
    const root = await shop(true);
    await register(root, taskOf(61));
    expect((await dispatchOf(root, coderBrief())).out).toBe(CHANGED);
  });
});

describe('a ledger from before the approval', () => {
  it('has no field that the new kinds of lines add, and each of its tasks waits for an approval', async () => {
    const root = await onboarded();
    await register(root, taskOf(61));
    expect(eventsOf(root)[0].tasks[0]).not.toHaveProperty('textHash');
    expect((await dispatchOf(root, coderBrief())).out).toBe(NONE);
    await approve(root);
    expect((await dispatchOf(root, coderBrief())).code).toBe(0);
  });

  it('still takes the return of a dispatch that was open, for the agent that is out must be heard', async () => {
    const root = written(LEDGER);
    const { code, out } = await callLoop(['ledger', 'return', '--rfc', String(RFC), '--dispatch', 'd4', '--input', '-'], { root, home: root, stdin: reply(reviewDone()) });
    expect([code, out]).toEqual([0, 'recorded return of d4: done']);
  });
});
