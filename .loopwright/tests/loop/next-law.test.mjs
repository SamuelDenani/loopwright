import { describe, it, expect } from 'vitest';
import { law } from '../../loop/lib/ledger/next.mjs';

const task = (id, paths, extra = {}) => ({ rfc: 12, id, paths, waitsOn: [], labels: [], ...extra });
const run = (id, paths, rfc = 12) => ({ rfc, id, paths });
const go = (tasks, running = [], extra = {}) => law({ tasks, running, limit: 3, shared: [], forces: [], ...extra });
const ids = (list) => list.map(({ id }) => id);
const reasonsOf = (result, id) => result.wait.find((one) => one.id === id).reasons;

describe('what may start (A1)', () => {
  const tasks = [task(1, ['src/a/**']), task(2, ['src/b/**']), task(3, ['src/a/x.ts']), task(4, ['src/c/**'], { waitsOn: [9] })];

  it('starts the free tasks that are disjoint, and each of the others says what it waits for', () => {
    const result = go(tasks, [], { limit: 9 });
    expect(ids(result.start)).toEqual([1, 2]);
    expect(reasonsOf(result, 3)).toEqual([{ kind: 'overlap', with: { rfc: 12, id: 1 }, ours: 'src/a/x.ts', theirs: 'src/a/**' }]);
    expect(reasonsOf(result, 4)).toEqual([{ kind: 'blocked', by: [9] }]);
  });

  it('holds back what overlaps a task that runs, naming both paths', () => {
    const result = go([task(5, ['src/pay/**'])], [run(7, ['src/pay/card.ts'])]);
    expect(reasonsOf(result, 5)).toEqual([{ kind: 'overlap', with: { rfc: 12, id: 7 }, ours: 'src/pay/**', theirs: 'src/pay/card.ts' }]);
  });

  it('gives every reason that holds, not the first one', () => {
    const result = go([task(5, ['src/pay/**'], { waitsOn: [2] })], [run(7, ['src/pay/**']), run(8, ['src/x/**']), run(9, ['src/y/**'])]);
    expect(reasonsOf(result, 5).map(({ kind }) => kind)).toEqual(['blocked', 'overlap', 'limit']);
  });

  it('counts the tasks of other RFCs for overlap, and says which RFC', () => {
    const result = go([task(5, ['src/pay/**'])], [run(40, ['src/pay/**'], 7)]);
    expect(reasonsOf(result, 5)[0].with).toEqual({ rfc: 7, id: 40 });
  });
});

describe('a path written without /**', () => {
  it('may name a folder: it meets what is inside it, and the other way round', () => {
    expect(ids(go([task(1, ['src/catalog']), task(2, ['src/catalog/**']), task(3, ['src/catalog/a.ts']), task(4, ['src'])]).start)).toEqual([1]);
    expect(reasonsOf(go([task(2, ['src/catalog/**'])], [run(1, ['src/catalog'])]), 2)[0]).toMatchObject({ kind: 'overlap', ours: 'src/catalog/**', theirs: 'src/catalog' });
  });
});

describe('the limit (A2)', () => {
  const disjoint = [1, 2, 3, 4].map((id) => task(id, [`src/${id}/**`]));

  it('lets one run at a time with a limit of 1', () => {
    const result = go(disjoint, [], { limit: 1 });
    expect(ids(result.start)).toEqual([1]);
    expect(reasonsOf(result, 2)).toEqual([{ kind: 'limit', limit: 1, held: [{ rfc: 12, id: 1 }] }]);
  });

  it('lets three run with a limit of 3, and counts what already runs, of any RFC', () => {
    expect(ids(go(disjoint).start)).toEqual([1, 2, 3]);
    const result = go(disjoint, [run(50, ['lib/**'], 7)]);
    expect(ids(result.start)).toEqual([1, 2]);
    expect(reasonsOf(result, 3)[0]).toEqual({ kind: 'limit', limit: 3, held: [{ rfc: 7, id: 50 }, { rfc: 12, id: 1 }, { rfc: 12, id: 2 }] });
  });

  it('starts nothing when the limit is already filled', () => {
    expect(go(disjoint, [run(50, ['a/**']), run(51, ['b/**'])], { limit: 2 }).start).toEqual([]);
  });
});

describe('a task with no paths, and an ops task (A6)', () => {
  it('runs alone: it waits for what runs, and what comes after it waits for it', () => {
    const result = go([task(1, []), task(2, ['src/b/**'])]);
    expect(ids(result.start)).toEqual([1]);
    expect(reasonsOf(result, 2)[0]).toMatchObject({ kind: 'overlap', with: { id: 1 }, ours: 'src/b/**', theirs: '**' });
    expect(reasonsOf(go([task(1, [])], [run(7, ['src/a/**'])]), 1)[0]).toMatchObject({ kind: 'overlap', with: { id: 7 } });
  });

  it('never starts an ops task, and it holds no place', () => {
    const result = go([task(1, ['src/a/**'], { labels: ['ops'] }), task(2, ['src/a/**'])]);
    expect(ids(result.start)).toEqual([2]);
    expect(reasonsOf(result, 1)).toEqual([{ kind: 'ops' }]);
  });
});

describe('shared files', () => {
  it('never make a task wait, whatever the other side covers', () => {
    const shared = ['package-lock.json'];
    expect(ids(go([task(1, ['src/a/**', 'package-lock.json']), task(2, ['src/b/**', 'package-lock.json'])], [], { shared }).start)).toEqual([1, 2]);
    expect(ids(go([task(1, ['package-lock.json'])], [run(7, [])], { shared }).start)).toEqual([1]);
  });

  it('still make a task wait for the rest of its paths', () => {
    const result = go([task(2, ['src/a/**', 'package-lock.json'])], [run(7, ['src/a/**', 'package-lock.json'])], { shared: ['package-lock.json'] });
    expect(reasonsOf(result, 2)[0]).toMatchObject({ ours: 'src/a/**', theirs: 'src/a/**' });
  });
});
