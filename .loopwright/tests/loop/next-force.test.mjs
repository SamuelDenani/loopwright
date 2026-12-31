import { describe, it, expect } from 'vitest';
import { law } from '../../loop/lib/ledger/next.mjs';

const task = (id, paths) => ({ rfc: 12, id, paths, waitsOn: [], labels: [] });
const run = (id, paths) => ({ rfc: 12, id, paths });
const go = (tasks, running, forces) => law({ tasks, running, limit: 3, shared: [], forces });
const WORDS = 'Go ahead, I will merge them in order.';

describe('a force (A5)', () => {
  const tasks = [task(2, ['src/a/**']), task(3, ['src/a/**'])];

  it('is refused with no force, and with one that holds no words', () => {
    expect(go(tasks, [run(1, ['src/a/**'])], []).start).toEqual([]);
    expect(go(tasks, [run(1, ['src/a/**'])], [{ task: 2, over: 1, said: '  ' }]).start).toEqual([]);
  });

  it('lets that task over that one, and prints the words', () => {
    const result = go(tasks, [run(1, ['src/a/**'])], [{ task: 2, over: 1, said: WORDS }]);
    expect(result.start).toEqual([{ ...tasks[0], forced: [{ over: 1, said: WORDS }] }]);
    expect(result.wait.map(({ id }) => id)).toEqual([3]);
  });

  it('is for the task and the pair that it names, and no other', () => {
    const forces = [{ task: 2, over: 1, said: WORDS }];
    expect(go([task(2, ['src/a/**'])], [run(8, ['src/a/**'])], forces).start).toEqual([]);
    expect(go([task(2, ['src/a/**'])], [run(8, ['src/a/**']), run(1, ['src/a/**'])], forces).start).toEqual([]);
    expect(go([task(1, ['src/a/**'])], [run(2, ['src/a/**'])], forces).start).toEqual([]);
    expect(go([task(3, ['src/a/**'])], [run(1, ['src/a/**'])], forces).start).toEqual([]);
  });

  it('does not lift the limit or a blocker', () => {
    const forces = [{ task: 2, over: 1, said: WORDS }];
    const blocked = { ...task(2, ['src/a/**']), waitsOn: [5] };
    expect(go([blocked], [run(1, ['src/a/**'])], forces).wait[0].reasons).toEqual([{ kind: 'blocked', by: [5] }]);
  });
});
