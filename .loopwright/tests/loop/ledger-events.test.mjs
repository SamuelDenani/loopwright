import { beforeAll, describe, it, expect } from 'vitest';
import { SLOW, warm, coderBrief, dispatchOf, eventsOf, ledger, registered, returns, status, taskOf, textOf } from './ledger-support.mjs';

beforeAll(warm, SLOW);

const RULING = { task: 61, question: 'Cents or euros?', decision: 'Cents.', by: 'author', costIfWrong: 'A migration.' };

describe('ruling', () => {
  it('is written as given, for a task, a dispatch, or neither', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief());
    for (const body of [RULING, { ...RULING, task: undefined, dispatch: 'd1' }, { ...RULING, task: undefined }]) expect((await ledger(root, 'ruling', body)).code).toBe(0);
    expect(eventsOf(root).slice(2).map(({ type: _type, at: _at, ...rest }) => rest)).toEqual([RULING, { ...RULING, task: undefined, dispatch: 'd1' }, { ...RULING, task: undefined }].map((one) => JSON.parse(JSON.stringify(one))));
  });

  it.each([
    [{ ...RULING, by: 'robot' }, 'input.by must be author or coordinator'],
    [{ ...RULING, costIfWrong: undefined }, 'input.costIfWrong is missing'],
    [{ ...RULING, task: 99 }, 'task #99 is not registered'],
    [{ ...RULING, task: undefined, dispatch: 'd9' }, 'there is no dispatch d9'],
    [{ ...RULING, task: 62, dispatch: 'd1' }, 'd1 is a dispatch of task #61, and the ruling names task #62'],
  ])('is refused for %j', async (body, what) => {
    const root = await registered([taskOf(61), taskOf(62)]);
    await dispatchOf(root, coderBrief());
    const before = textOf(root);
    const { code, out } = await ledger(root, 'ruling', body);
    expect(code).toBe(1);
    expect(out).toContain(what);
    expect(textOf(root)).toBe(before);
  });
});

describe('a ruling that names only the task', () => {
  it('is recorded, with a note that names the dispatch that it would have to carry to end the open question', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief());
    await returns(root, 'd1', { outcome: 'needs-clarification', question: 'Cents or euros?' });
    const { code, out } = await ledger(root, 'ruling', RULING);
    expect(code).toBe(0);
    expect(out).toBe('recorded ruling\nNOTE ruling: task #61 has an open question at d1, and this ruling names only the task, so it stays open: name "dispatch": "d1" to end it');
    expect((await status(root)).tasks[0].status).toBe('needs-answer');
    expect((await ledger(root, 'ruling', { ...RULING, task: undefined, dispatch: 'd1' })).out).toBe('recorded ruling');
    expect((await status(root)).tasks[0].status).toBe('working');
  });

  it('has no note when nothing is open, and for a ruling that names the dispatch', async () => {
    const root = await registered();
    expect((await ledger(root, 'ruling', RULING)).out).toBe('recorded ruling');
  });

  it('does not take a name of Object for a dispatch', async () => {
    const root = await registered();
    expect((await ledger(root, 'ruling', { ...RULING, task: undefined, dispatch: 'constructor' })).out).toBe('REFUSED ruling: there is no dispatch constructor');
  });
});

describe('force', () => {
  it('is written with the words of the author, for two tasks that exist and differ', async () => {
    const root = await registered([taskOf(61), taskOf(62)]);
    expect((await ledger(root, 'force', { task: 62, over: 61, said: 'Run them together.' })).code).toBe(0);
    expect(eventsOf(root).at(-1)).toEqual({ type: 'force', at: '2026-01-02T03:04:05.000Z', task: 62, over: 61, said: 'Run them together.' });
    expect((await status(root)).forces).toHaveLength(1);
  });

  it.each([
    [{ task: 62, over: 62, said: 'x' }, 'a task is not forced over itself'],
    [{ task: 9, over: 61, said: 'x' }, 'task #9 is not registered'],
    [{ task: 62, over: 61 }, 'input.said is missing'],
  ])('is refused for %j', async (body, what) => {
    const root = await registered([taskOf(61), taskOf(62)]);
    const { code, out } = await ledger(root, 'force', body);
    expect(code).toBe(1);
    expect(out).toContain(what);
  });
});

describe('force over a task that this RFC does not know', () => {
  it('is recorded, and the output says that the task is not one of this RFC, so that a typing error is seen', async () => {
    const root = await registered([taskOf(61), taskOf(62)]);
    const { code, out } = await ledger(root, 'force', { task: 62, over: 71, said: 'Go on.' });
    expect(code).toBe(0);
    expect(out.split('\n')).toEqual(['recorded force', 'NOTE force: task #71 is not registered in this RFC. It counts only if it is a task of another RFC of this repo.']);
    expect(eventsOf(root).at(-1)).toMatchObject({ type: 'force', task: 62, over: 71 });
  });

  it('says nothing more for a task that this RFC has', async () => {
    const root = await registered([taskOf(61), taskOf(62)]);
    expect((await ledger(root, 'force', { task: 62, over: 61, said: 'Go on.' })).out).toBe('recorded force');
  });
});

describe('merged and closed', () => {
  it('end a task, once, and say so in the status', async () => {
    const root = await registered([taskOf(61), taskOf(62)]);
    expect((await ledger(root, 'merged', { task: 61, pr: 70, commit: 'abc1234' })).code).toBe(0);
    expect((await ledger(root, 'closed', { task: 62, why: 'Dropped for now.' })).code).toBe(0);
    const { tasks } = await status(root);
    expect(tasks.map(({ id, status: s, merged, closed }) => [id, s, merged?.pr, closed?.why])).toEqual([[61, 'merged', 70, undefined], [62, 'closed', undefined, 'Dropped for now.']]);
  });

  it.each([
    ['merged', { task: 61, pr: 70, commit: 'abc1234' }, { task: 61, pr: 71, commit: 'abc1234' }],
    ['closed', { task: 61, why: 'x' }, { task: 61, why: 'y' }],
  ])('refuse a task that has ended already, when %s', async (event, first, second) => {
    const root = await registered();
    await ledger(root, event, first);
    const { code, out } = await ledger(root, event, second);
    expect([code, out]).toEqual([1, `REFUSED ${event}: task #61 is ${event === 'merged' ? 'merged' : 'closed'} already`]);
  });

  it.each([
    ['merged', { task: 99, pr: 70, commit: 'abc1234' }, 'task #99 is not registered'],
    ['merged', { task: 61, pr: 70, commit: 'not a commit' }, 'input.commit must be a commit'],
    ['merged', { task: 61, pr: 70, commit: 'abc123' }, 'input.commit must be a commit'],
    ['merged', { task: 61, pr: 70, commit: 'a'.repeat(41) }, 'input.commit must be a commit'],
    ['closed', { task: 61 }, 'input.why is missing'],
  ])('refuse %s for %j', async (event, body, what) => {
    const root = await registered();
    const { code, out } = await ledger(root, event, body);
    expect(code).toBe(1);
    expect(out).toContain(what);
  });
});
