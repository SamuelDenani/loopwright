import { describe, it, expect } from 'vitest';
import { callLoop, git, makeRepo } from './support.mjs';
import { A1, coderBrief, dispatchOf, eventsOf, ledger, registered, taskOf, textOf, status } from './ledger-support.mjs';

// The tasks need no persona and no map, so a bare repo is enough.
const bare = () => makeRepo();
const tasksOf = (root, ...tasks) => ledger(root, 'tasks', { base: 'main', tasks });
const noBase = (root, ...tasks) => ledger(root, 'tasks', { tasks });

describe('loop ledger tasks', () => {
  it('writes the approved set as one line, and says what it recorded', async () => {
    const root = bare();
    const { code, out } = await tasksOf(root, taskOf(61), taskOf(62, { blockedBy: [61], paths: [], labels: ['ops'] }));
    expect([code, out]).toEqual([0, 'recorded tasks: #61, #62']);
    expect(eventsOf(root)).toEqual([{ type: 'tasks', at: '2026-01-02T03:04:05.000Z', base: 'main', tasks: [taskOf(61), taskOf(62, { blockedBy: [61], paths: [], labels: ['ops'] })] }]);
  });

  it('takes the paths in the one form that the map uses, and leaves out blockedBy and labels as empty', async () => {
    const root = bare();
    const { id, title, criteria } = taskOf(61);
    await ledger(root, 'tasks', { base: 'main', tasks: [{ id, title, criteria, paths: ['./src//checkout/**'] }] });
    expect(eventsOf(root)[0].tasks[0]).toEqual({ id, title, paths: ['src/checkout/**'], blockedBy: [], criteria, labels: [] });
  });

});

describe('loop ledger tasks, when it refuses', () => {
  it.each([
    ['a task with no paths field, which is not the same as no paths', { id: 7, title: 'x', criteria: [A1] }, 'input.tasks[0].paths is missing'],
    ['a task with no criteria', taskOf(7, { criteria: [] }), 'input.tasks[0].criteria needs at least 1'],
    ['a path that is not a file or dir/**', taskOf(7, { paths: ['src/*.ts'] }), 'src/*.ts'],
    ['a field that nobody asked for', taskOf(7, { wave: 1 }), 'unknown field "wave"'],
    ['an id that is not whole', taskOf(1.5), 'input.tasks[0].id must be a whole number above zero'],
    ['an id that is text', taskOf('61'), 'input.tasks[0].id must be a whole number above zero'],
    ['an id of zero', taskOf(0), 'input.tasks[0].id must be a whole number above zero'],
  ])('refuses %s', async (_, task, what) => {
    const root = bare();
    const { code, out } = await tasksOf(root, task);
    expect(code).toBe(1);
    expect(out).toContain('REFUSED tasks: ');
    expect(out).toContain(what);
  });

  it('refuses a blocker that is in neither the set nor the ledger, a task that blocks itself, and the same id twice', async () => {
    const root = bare();
    const { out } = await tasksOf(root, taskOf(1, { blockedBy: [1, 9] }), taskOf(2), taskOf(2));
    expect(out.split('\n')).toEqual([
      'REFUSED tasks: #2 is in the set twice',
      'REFUSED tasks: #1 is blocked by itself',
      'REFUSED tasks: #1 is blocked by #9, which is not in the set or in the ledger',
    ]);
  });

  it('refuses a criterion id that a task uses twice', async () => {
    const { out } = await tasksOf(bare(), taskOf(1, { criteria: [A1, A1] }));
    expect(out).toBe('REFUSED tasks: #1 has the criterion A1 twice');
  });

  it('refuses a cycle, naming it, also one that closes through a task that is in the ledger already', async () => {
    const root = bare();
    expect((await tasksOf(root, taskOf(1), taskOf(2, { blockedBy: [1] }))).code).toBe(0);
    const { code, out } = await tasksOf(root, taskOf(1, { blockedBy: [2] }));
    expect(code).toBe(1);
    expect(out).toBe('REFUSED tasks: tasks block each other in a circle: #1, #2, #1');
  });

  it('accepts a blocker that the ledger has', async () => {
    const root = bare();
    await tasksOf(root, taskOf(1));
    expect((await tasksOf(root, taskOf(2, { blockedBy: [1] }))).code).toBe(0);
  });

});

describe('loop ledger tasks, sent again', () => {
  it('changes nothing when it refuses', async () => {
    const root = bare();
    await tasksOf(root, taskOf(1));
    const before = textOf(root);
    expect((await tasksOf(root, taskOf(2, { blockedBy: [9] }))).code).toBe(1);
    expect(textOf(root)).toBe(before);
  });

  it('sent again replaces the tasks that it names and leaves the others', async () => {
    const root = bare();
    await tasksOf(root, taskOf(1), taskOf(2));
    await tasksOf(root, taskOf(1, { title: 'Renamed', paths: ['src/catalog/**'] }));
    const { tasks } = await status(root);
    expect(tasks.map(({ id, title }) => [id, title])).toEqual([[1, 'Renamed'], [2, 'Task 2']]);
  });

  it.each(['merged', 'closed'])('refuses to change a task that is %s, and takes it back unchanged', async (end) => {
    const root = bare();
    await tasksOf(root, taskOf(1), taskOf(2));
    const body = end === 'merged' ? { task: 1, pr: 70, commit: 'abc1234' } : { task: 1, why: 'Dropped.' };
    expect((await ledger(root, end, body)).code).toBe(0);
    const refused = await tasksOf(root, taskOf(1, { title: 'Other' }));
    expect(refused.code).toBe(1);
    expect(refused.out).toBe(`REFUSED tasks: #1 is ${end}, and a task that is ${end} is not changed`);
    expect((await tasksOf(root, taskOf(1), taskOf(2, { title: 'Other' }))).code).toBe(0);
  });

  it('is usage, and not a refusal, with no --rfc or with no input', async () => {
    const root = bare();
    expect((await callLoop(['ledger', 'tasks', '--input', '-'], { root, stdin: '{}' })).code).toBe(2);
    expect((await callLoop(['ledger', 'tasks', '--rfc', '12'], { root })).code).toBe(2);
    expect((await callLoop(['ledger', 'nope', '--rfc', '12'], { root })).code).toBe(2);
  });
});

describe('the branch that the RFC goes into', () => {
  const withOrigin = (head) => {
    const root = bare();
    const remote = makeRepo();
    git(remote, 'branch', '-m', head);
    git(root, 'remote', 'add', 'origin', remote);
    git(root, 'fetch', '-q', 'origin');
    git(root, 'remote', 'set-head', 'origin', head);
    return root;
  };

  it('is the default branch of origin when the body gives none, and never assumed to be main', async () => {
    const root = withOrigin('trunk');
    expect((await noBase(root, taskOf(1))).code).toBe(0);
    expect((await status(root)).base).toBe('trunk');
  });

  it('is refused with a way out when the body gives none and origin has none', async () => {
    const root = bare();
    const { code, out } = await noBase(root, taskOf(1));
    expect([code, out]).toEqual([1, 'REFUSED tasks: the branch that the RFC goes into is not known: this repo has no default branch of origin to read. Send "base" in the body.']);
  });

});

describe('the branch that the RFC goes into, once it is known', () => {
  it('is kept when a later body gives none, and is not asked for again', async () => {
    const root = bare();
    await tasksOf(root, taskOf(1));
    expect((await noBase(root, taskOf(2))).code).toBe(0);
    expect(eventsOf(root)[1].base).toBe('main');
  });

  it('may change before a task has started, and not after', async () => {
    const root = await registered();
    expect((await ledger(root, 'tasks', { base: 'develop', tasks: [taskOf(61)] })).code).toBe(0);
    expect((await status(root)).base).toBe('develop');
    await dispatchOf(root, coderBrief());
    const { code, out } = await ledger(root, 'tasks', { base: 'main', tasks: [taskOf(61)] });
    expect([code, out]).toEqual([1, 'REFUSED tasks: the base is develop and a task has started: it is not changed to main']);
  });

  it('is refused when it is not a branch name, or starts with a dash, and goes through when it is one', async () => {
    const root = bare();
    for (const base of ['-x', '--help', 'a b', 'a..b', 'a~1', '@{-1}', 'x.lock', '@', 'HEAD']) {
      const { code, out } = await ledger(root, 'tasks', { base, tasks: [taskOf(1)] });
      expect([code, out], base).toEqual([1, `REFUSED tasks: "${base}" is not the name of a branch`]);
    }
    git(root, 'checkout', '-q', '-b', 'other');
    git(root, 'checkout', '-q', '-');
    const back = await ledger(root, 'tasks', { base: '@{-1}', tasks: [taskOf(1)] });
    expect(back.out).toBe('REFUSED tasks: "@{-1}" is not the name of a branch');
    expect((await ledger(root, 'tasks', { base: 'release/1.x', tasks: [taskOf(1)] })).code).toBe(0);
  });

  it('counts a task that ended as one that started', async () => {
    const root = bare();
    await tasksOf(root, taskOf(1));
    await ledger(root, 'closed', { task: 1, why: 'Dropped.' });
    const { out } = await ledger(root, 'tasks', { base: 'develop', tasks: [taskOf(2)] });
    expect(out).toBe('REFUSED tasks: the base is main and a task has started: it is not changed to develop');
  });
});
