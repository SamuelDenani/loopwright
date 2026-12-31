import { createHash } from 'node:crypto';
import { beforeAll, describe, it, expect } from 'vitest';
import { briefOf, onboarded } from './brief-support.mjs';
import { A1, A2, PERSON, SLOW, approve, dispatchOf, eventsOf, ledger, returns, taskOf, textOf, warm } from './ledger-support.mjs';


beforeAll(warm, SLOW);

const sha = (text) => createHash('sha256').update(text).digest('hex');
const only = (task) => ({ base: 'main', tasks: [task] });
const hashOf = (root) => eventsOf(root).filter(({ type }) => type === 'approval').at(-1).hash;
const PLAN = { outcome: 'done', evidence: [{ command: 'c', showed: 's' }], notChecked: 'n', spec: 'docs/specs/issue-61.md', paths: ['src/checkout/**'] };

/** A shop with task 61 registered and nothing approved. */
async function bare(task = taskOf(61)) {
  const root = await onboarded();
  expect((await ledger(root, 'tasks', only(task))).code).toBe(0);
  return root;
}

describe('loop ledger approval of a task', () => {
  it('writes who approved it and the hash of what was approved, which the command works out', async () => {
    const root = await bare(taskOf(61, { text: 'Goal.' }));
    const { code, out } = await approve(root);
    expect([code, out]).toEqual([0, 'recorded approval']);
    const criteria = [A1, A2].map(({ id, action, effect, check }) => [id, action, effect, check]);
    expect(eventsOf(root).at(-1)).toEqual({
      type: 'approval', at: '2026-01-02T03:04:05.000Z', task: 61, hash: sha(JSON.stringify(['Task 61', ['src/checkout/**'], criteria, sha('Goal.')])), ...PERSON,
    });
  });

  it('has a hash that does not depend on the order of the keys of what was sent', async () => {
    const shuffled = (task) => JSON.stringify({ tasks: [{ text: 'Goal.', labels: [], criteria: task.criteria.map((one) => Object.fromEntries(Object.entries(one).reverse())), blockedBy: [], paths: task.paths, title: task.title, id: 61 }], base: 'main' });
    const [one, two] = [await bare(taskOf(61, { text: 'Goal.' })), await onboarded()];
    expect((await ledger(two, 'tasks', shuffled(taskOf(61)))).code).toBe(0);
    await approve(one);
    await ledger(two, 'approval', JSON.stringify({ where: PERSON.where, who: PERSON.who, by: PERSON.by, task: 61 }));
    expect(hashOf(one)).toBe(hashOf(two));
  });

  it('changes with the title, the paths, the criteria and the text, and not with the blockers or the labels', async () => {
    const hashes = [];
    for (const extra of [{}, { title: 'Other' }, { paths: ['src/catalog/**'] }, { criteria: [A1] }, { text: 'Changed.' }, { labels: ['ops'] }, { blockedBy: [60] }]) {
      const root = await onboarded();
      await ledger(root, 'tasks', only(taskOf(60)));
      await ledger(root, 'tasks', only(taskOf(61, { text: 'Goal.', ...extra })));
      await approve(root);
      hashes.push(hashOf(root));
    }
    expect(hashes.slice(1, 5).every((hash) => hash !== hashes[0])).toBe(true);
    expect(new Set(hashes.slice(1, 5)).size).toBe(4);
    expect(hashes.slice(5)).toEqual([hashes[0], hashes[0]]);
  });

  it('has no hash that the body may give', async () => {
    const root = await bare();
    expect((await approve(root, 61, { hash: 'abc' })).out).toBe('REFUSED approval: input: unknown field "hash"');
  });
});

describe('loop ledger approval of a plan', () => {
  it('writes the acceptance of a planner that came back done, with no hash', async () => {
    const root = await bare();
    await approve(root);
    await dispatchOf(root, briefOf('planner'));
    await returns(root, 'd1', PLAN);
    const { code } = await ledger(root, 'approval', { dispatch: 'd1', by: 'agent', who: 'coordinator', where: 'the plan has no contradiction' });
    expect(code).toBe(0);
    expect(eventsOf(root).at(-1)).toEqual({ type: 'approval', at: '2026-01-02T03:04:05.000Z', dispatch: 'd1', by: 'agent', who: 'coordinator', where: 'the plan has no contradiction' });
  });
});

/** What the command said and whether the ledger is as it was. */
async function tried(root, body) {
  const was = textOf(root);
  const { code, out } = await ledger(root, 'approval', body);
  return { code, lines: out.split('\n'), untouched: textOf(root) === was };
}
const gaps = (...what) => ({ code: 1, lines: what.map((one) => `REFUSED approval: ${one}`), untouched: true });
const LOOSE = { by: 'person', who: 'octocat', where: 'said so' };

describe('loop ledger approval, when it refuses', () => {
  it.each([
    ['no by', { task: 61, who: 'octocat', where: 'said so' }, ['input.by is missing']],
    ['no where', { task: 61, by: 'person', who: 'octocat' }, ['input.where is missing']],
    ['no who', { task: 61, by: 'person', where: 'said so' }, ['input.who is missing']],
    ['another value in by', { task: 61, ...LOOSE, by: 'coordinator' }, ['input.by must be person or agent']],
    ['a by that is the empty text', { task: 61, ...LOOSE, by: '' }, ['input.by must be person or agent']],
    ['a where that says nothing', { task: 61, ...LOOSE, where: '  ' }, ['input.where must be text that says something']],
    ['all of them at once', { task: 61 }, ['input.by is missing', 'input.who is missing', 'input.where is missing']],
    ['neither a task nor a dispatch, and the gaps beside it', { by: 'robot' }, ['input.by must be person or agent', 'input.who is missing', 'input.where is missing', 'input needs "task" or "dispatch", one of them']],
    ['both a task and a dispatch', { task: 61, dispatch: 'd1', ...LOOSE }, ['input needs "task" or "dispatch", one of them']],
    ['a task that is not registered', { task: 99, ...LOOSE }, ['task #99 is not registered']],
    ['a dispatch that is not there', { dispatch: 'd9', ...LOOSE }, ['there is no dispatch d9; the ledger has none']],
  ])('refuses %s, and records nothing', async (_, body, what) => {
    expect(await tried(await bare(), body)).toEqual(gaps(...what));
  });

  it('refuses a task that has ended, and a dispatch that is not a plan that came back done', async () => {
    const root = await bare();
    await approve(root);
    await dispatchOf(root, briefOf('coder', { step: { n: 1, of: 1, text: 'Do it.' } }));
    expect((await tried(root, { dispatch: 'd1', ...LOOSE })).lines).toEqual(['REFUSED approval: d1 is a coder: only the dispatch of a planner has a plan to accept']);
    await dispatchOf(root, briefOf('planner'));
    expect((await tried(root, { dispatch: 'd2', ...LOOSE })).lines).toEqual(['REFUSED approval: d2 has not come back done (it is still open)']);
    await ledger(root, 'closed', { task: 61, why: 'Dropped.' });
    expect(await tried(root, { task: 61, ...LOOSE })).toEqual(gaps('task #61 is closed already'));
  });
});
