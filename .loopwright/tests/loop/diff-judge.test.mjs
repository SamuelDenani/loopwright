import { describe, it, expect } from 'vitest';
import { judgeDiff } from '../../loop/lib/ledger/diff-judge.mjs';

const other = (id, status, paths, sharedChanged = []) => ({ rfc: 12, id, status, paths, sharedChanged });
const judge = (extra) => judgeDiff({ id: 62, changed: [], paths: ['src/own/**'], shared: [], others: [], forces: [], ...extra });

describe('a real diff against what was declared (A4)', () => {
  it('lists the files outside the declared paths, and none for a task with no paths', () => {
    const changed = ['src/own/a.ts', 'src/own/deep/b.ts', 'src/elsewhere/c.ts', 'README.md'];
    expect(judge({ changed }).outside).toEqual(['src/elsewhere/c.ts', 'README.md']);
    expect(judge({ changed, paths: [] }).outside).toEqual([]);
  });

  it('says that a file that a running or a merged task covers needs an update onto it', () => {
    const others = [other(61, 'running', ['src/a/**']), other(63, 'merged', ['src/b/x.ts']), other(64, 'running', ['src/z/**'])];
    const { collisions } = judge({ changed: ['src/own/ok.ts', 'src/a/1.ts', 'src/a/2.ts', 'src/b/x.ts'], others });
    expect(collisions).toEqual([
      { with: { rfc: 12, id: 61 }, status: 'running', files: ['src/a/1.ts', 'src/a/2.ts'] },
      { with: { rfc: 12, id: 63 }, status: 'merged', files: ['src/b/x.ts'] },
    ]);
  });

  it('counts everything as covered by a task with no paths', () => {
    expect(judge({ changed: ['src/own/a.ts'], others: [other(61, 'running', [])] }).collisions).toHaveLength(1);
  });

  it('does not count a collision with the task that it was forced over', () => {
    const forces = [{ task: 62, over: 61, said: 'Go on.' }];
    expect(judge({ changed: ['src/a/1.ts'], others: [other(61, 'running', ['src/a/**'])], forces }).collisions).toEqual([]);
  });
});

describe('shared files in a real diff', () => {
  const shared = ['package-lock.json'];

  it('are never outside, and never collide, even with a task that has no paths', () => {
    const result = judge({ changed: ['package-lock.json'], shared, others: [other(61, 'running', [])] });
    expect(result.outside).toEqual([]);
    expect(result.collisions).toEqual([]);
  });

  it('are to be regenerated after the update when a merged task also changed them', () => {
    const others = [other(63, 'merged', ['src/b/**'], ['package-lock.json']), other(64, 'merged', ['src/c/**'], ['go.sum'])];
    expect(judge({ changed: ['package-lock.json', 'go.sum'], shared: [...shared, 'go.sum'], others }).regenerate).toEqual([
      { file: 'package-lock.json', by: [{ rfc: 12, id: 63 }] },
      { file: 'go.sum', by: [{ rfc: 12, id: 64 }] },
    ]);
  });

  it('are not listed when only a task that runs changed them, or when the branch did not', () => {
    expect(judge({ changed: ['package-lock.json'], shared, others: [other(61, 'running', ['src/a/**'], ['package-lock.json'])] }).regenerate).toEqual([]);
    expect(judge({ changed: ['src/own/a.ts'], shared, others: [other(63, 'merged', ['src/b/**'], ['package-lock.json'])] }).regenerate).toEqual([]);
  });
});
