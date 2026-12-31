import { beforeAll, describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { briefOf } from './brief-support.mjs';
import { SLOW, warm, CODER_DONE, coderBrief, dispatchOf, eventsOf, ledger, ledgerFile, registered, returns, reviewBrief, reviewDone, reviewed, status, taskOf, textOf } from './ledger-support.mjs';

beforeAll(warm, SLOW);

const promptsOf = (root) => join(dirname(ledgerFile(root)), 'rfc-12');
const filesOf = (root) => (existsSync(promptsOf(root)) ? readdirSync(promptsOf(root)) : []);

describe('loop ledger dispatch', () => {
  it('writes the prompt beside the ledger, records the whole dispatch, and prints what whoever opens the agent needs', async () => {
    const root = await registered();
    const { code, out } = await dispatchOf(root, coderBrief());
    const prompt = join(promptsOf(root), 'd1.md');
    expect(code).toBe(0);
    expect(out.split('\n')).toEqual(['id: d1', `prompt: ${prompt}`, 'model: sonnet', 'label: coder Vera · checkout']);
    expect(readFileSync(prompt, 'utf8')).toMatch(/^You are Vera, the builder of checkout\./);
    expect(eventsOf(root)[1]).toEqual({
      type: 'dispatch', at: '2026-01-02T03:04:05.000Z', id: 'd1', task: 61, role: 'coder', step: { n: 1, of: 3, text: 'Do step 1.' },
      area: 'checkout', others: [], persona: { area: 'checkout', role: 'builder', name: 'Vera', hash: expect.stringMatching(/^[0-9a-f]{64}$/) },
      model: 'sonnet', paths: ['src/checkout/place.ts', 'src/checkout/totals.ts'], criteria: ['A1'], head: expect.stringMatching(/^[0-9a-f]{40}$/), prompt,
    });
  });

  it('prints the same as JSON, and takes the reviewer persona, the model and the reason for a review of its own', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief());
    await returns(root, 'd1', CODER_DONE);
    const { out } = await dispatchOf(root, reviewBrief(['d1'], { model: 'sonnet', modelReason: 'Cheap check.' }), '--json');
    expect(JSON.parse(out)).toMatchObject({ id: 'd2', model: 'sonnet', label: 'reviewer Otto · checkout', torn: [] });
    expect(eventsOf(root).at(-1)).toMatchObject({ role: 'reviewer', scope: 'branch', reviews: ['d1'], modelReason: 'Cheap check.', persona: { role: 'reviewer', name: 'Otto' } });
  });

  it('gives each dispatch the next id, and keeps the reason it was given', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    await dispatchOf(root, coderBrief(2), '--reason', 'Because.');
    expect(eventsOf(root).slice(1).map(({ id, reason }) => [id, reason])).toEqual([['d1', undefined], ['d2', 'Because.']]);
  });

  it('refuses what the brief would refuse, and records nothing', async () => {
    const root = await registered();
    const { code, out } = await dispatchOf(root, briefOf('coder', { paths: ['src/generated/api.ts'] }));
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED brief: .*off limits/);
    expect(eventsOf(root)).toHaveLength(1);
  });
});

/** What a refused dispatch said, and whether the ledger and the prompts are as they were. */
async function tried(root, brief, ...args) {
  const was = JSON.stringify([textOf(root), filesOf(root)]);
  const { code, out } = await dispatchOf(root, brief, ...args);
  return { code, out, untouched: JSON.stringify([textOf(root), filesOf(root)]) === was };
}
const refusal = (message) => ({ code: 1, out: `REFUSED dispatch: ${message}`, untouched: true });

describe('a dispatch that the ledger refuses, and leaves as it was', () => {
  it('on a task that is not registered', async () => {
    const root = await registered();
    expect(await tried(root, coderBrief(1, { task: 99 }))).toEqual(refusal('task #99 is not registered: record the approved set with loop ledger tasks first'));
  });

  it.each(['merged', 'closed'])('on a task that is %s, whatever the reason', async (end) => {
    const root = await registered();
    await ledger(root, end, end === 'merged' ? { task: 61, pr: 70, commit: 'abc1234' } : { task: 61, why: 'Dropped.' });
    expect(await tried(root, coderBrief())).toEqual(refusal(`task #61 is ${end}: nothing is dispatched on it`));
    expect(await tried(root, coderBrief(), '--reason', 'Please.')).toEqual(refusal(`task #61 is ${end}: nothing is dispatched on it`));
  });

  it('that names a criterion that the task does not have', async () => {
    const root = await registered();
    const criteria = [{ id: 'A9', action: 'Do it', effect: 'It is done', check: 'Look' }];
    expect(await tried(root, coderBrief(1, { criteria }))).toEqual(refusal('criterion A9 is not one of task #61, which has A1, A2'));
  });

  it('on a step that is approved, until it is given a reason', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(2));
    await returns(root, 'd1', CODER_DONE);
    await dispatchOf(root, reviewBrief(['d1'], { scope: 'step' }));
    await returns(root, 'd2', reviewDone());
    expect(await tried(root, coderBrief(2))).toEqual(refusal('step 2 of task #61 is approved: say why it is done again with --reason'));
    expect((await dispatchOf(root, coderBrief(2), '--reason', 'The author asked for another take.')).code).toBe(0);
    expect((await dispatchOf(root, coderBrief(1))).code, 'another step needs no reason').toBe(0);
  });

  it('equal to one that is still open, until it is given a reason, which is how a dispatch is repeated after a crash', async () => {
    const root = await registered([taskOf(61), taskOf(62)]);
    await dispatchOf(root, coderBrief(1));
    expect(await tried(root, coderBrief(1))).toEqual(refusal('d1 is the same dispatch and has not come back: if its agent is gone, say so with --reason'));
    expect((await dispatchOf(root, coderBrief(2))).code, 'another step').toBe(0);
    expect((await dispatchOf(root, coderBrief(1, { task: 62 }))).code, 'another task').toBe(0);
    expect((await dispatchOf(root, coderBrief(1), '--reason', 'The session was killed.')).code).toBe(0);
  });
});

describe('a review that names what it reviews', () => {
  const reviewing = async (names, prepare = async () => {}) => {
    const root = await registered([taskOf(61), taskOf(62)]);
    await dispatchOf(root, coderBrief(1));
    await prepare(root);
    return tried(root, reviewBrief(names));
  };
  const returned = (root) => returns(root, 'd1', CODER_DONE);

  it('is refused when it names itself', async () => {
    expect(await reviewing(['d2'], returned)).toEqual(refusal('reviews names d2, which is this very dispatch'));
  });

  it('is refused when it names a dispatch that does not exist', async () => {
    expect(await reviewing(['d7'])).toEqual(refusal('reviews names d7, and there is no such dispatch'));
  });

  it('is refused when what it reviews has not come back, or came back with something else', async () => {
    expect(await reviewing(['d1'])).toEqual(refusal('reviews names d1, which has not come back done (it is still open)'));
    const blocked = (root) => returns(root, 'd1', { outcome: 'blocked', waitsFor: 'The API schema.' });
    expect(await reviewing(['d1'], blocked)).toEqual(refusal('reviews names d1, which has not come back done (it came back blocked)'));
  });

  it('is refused when it names a review', async () => {
    const root = await registered();
    await reviewed(root);
    const again = await tried(root, reviewBrief(['d2']), '--reason', 'Again.');
    expect(again).toEqual(refusal('reviews names d2, which is a review: a review is of work, and not of a review'));
  });

  it('is refused when it names a dispatch of another task', async () => {
    const root = await registered([taskOf(61), taskOf(62)]);
    await dispatchOf(root, coderBrief(1, { task: 62 }));
    await returns(root, 'd1', CODER_DONE);
    expect(await tried(root, reviewBrief(['d1']))).toEqual(refusal('reviews names d1, which is a dispatch of task #62, and this is a review of task #61'));
  });

  it('goes through when what it reviews came back done', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    await returns(root, 'd1', CODER_DONE);
    expect((await dispatchOf(root, reviewBrief(['d1']))).code).toBe(0);
  });
});

describe('the problems of a dispatch', () => {
  it('are those of the brief and those of the ledger, listed together', async () => {
    const root = await registered();
    await ledger(root, 'closed', { task: 61, why: 'Dropped.' });
    const { code, out } = await dispatchOf(root, coderBrief(1, { paths: ['src/generated/api.ts'], criteria: [{ id: 'A9', action: 'a', effect: 'e', check: 'c' }] }));
    expect(code).toBe(1);
    expect(out.split('\n').map((one) => one.split(':')[0])).toEqual(['REFUSED brief', 'REFUSED dispatch']);
    expect(out).toContain('off limits');
    expect(out).toContain('task #61 is closed');
  });

  it('are those of the brief alone when the brief is not even an object', async () => {
    const root = await registered();
    const { code, out } = await dispatchOf(root, '[]');
    expect([code, out]).toEqual([1, 'REFUSED brief: the brief must be a JSON object']);
  });

  it('do not take a name of Object for a dispatch', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    await returns(root, 'd1', CODER_DONE);
    expect((await dispatchOf(root, reviewBrief(['constructor']))).out).toBe('REFUSED dispatch: reviews names constructor, and there is no such dispatch');
  });
});
