import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { makeRepo } from './support.mjs';
import { eventsOf, ledger, taskOf, textOf } from './ledger-support.mjs';

const sha = (text) => createHash('sha256').update(text).digest('hex');
const tasksOf = (root, ...tasks) => ledger(root, 'tasks', { base: 'main', tasks });

describe('the text of a task, as `tracker text` prints it', () => {
  it('is kept as its hash and never as text, and a task sent with no text has no such field', async () => {
    const root = makeRepo();
    const text = 'Goal.\n\n- [ ] **A1** Pay → Total drops';
    expect((await tasksOf(root, taskOf(61, { text }), taskOf(62))).code).toBe(0);
    const [one, two] = eventsOf(root)[0].tasks;
    expect(one).toEqual({ ...taskOf(61), textHash: sha(text) });
    expect(two).toEqual(taskOf(62));
    expect(textOf(root)).not.toContain('Goal.');
    expect(textOf(root).split('"textHash"')).toHaveLength(2);
  });

  it('is refused when it says nothing', async () => {
    const { code, out } = await tasksOf(makeRepo(), taskOf(61, { text: '  ' }));
    expect([code, out]).toEqual([1, 'REFUSED tasks: input.tasks[0].text must be text that says something']);
  });

  it.each(['merged', 'closed'])('is not changed on a task that is %s, and may be added to one that has none', async (end) => {
    const root = makeRepo();
    await tasksOf(root, taskOf(1), taskOf(2, { text: 'Old.' }), taskOf(3));
    const body = (task) => (end === 'merged' ? { task, pr: 70, commit: 'abc1234' } : { task, why: 'Dropped.' });
    await ledger(root, end, body(2));
    await ledger(root, end, body(3));
    expect((await tasksOf(root, taskOf(2, { text: 'New.' }))).out).toBe(`REFUSED tasks: #2 is ${end}, and a task that is ${end} is not changed`);
    expect((await tasksOf(root, taskOf(2, { text: 'Old.' }), taskOf(3, { text: 'Now there is one.' }))).code).toBe(0);
  });
});
