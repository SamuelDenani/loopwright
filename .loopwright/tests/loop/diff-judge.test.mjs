import { describe, it, expect } from 'vitest';
import { judgeDiff } from '../../loop/lib/ledger/diff-judge.mjs';

const other = (id, status, paths, extra = {}) => ({ rfc: 12, id, status, paths, sharedChanged: [], ...extra });
const judge = (extra) => judgeDiff({ id: 62, changed: [], paths: ['src/own/**'], shared: [], others: [], forces: [], baseChanged: [], ...extra });

describe('a real diff against what was declared (A4)', () => {
  it('lists the files outside the declared paths, and none for a task with no paths', () => {
    const changed = ['src/own/a.ts', 'src/own/deep/b.ts', 'src/elsewhere/c.ts', 'README.md'];
    expect(judge({ changed }).outside).toEqual(['src/elsewhere/c.ts', 'README.md']);
    expect(judge({ changed, paths: [] }).outside).toEqual([]);
  });

  it('reads a path without /** as a folder, in any case, and a file name that holds * or {', () => {
    expect(judge({ changed: ['src/Own/[id]/*.ts', 'src/own/{x}.ts', 'src/ownership.ts'], paths: ['src/own'] }).outside).toEqual(['src/ownership.ts']);
  });

  it('says that a file that a running or a merged task covers needs an update onto it', () => {
    const others = [other(61, 'running', ['src/a/**']), other(63, 'merged', ['src/b/x.ts']), other(64, 'running', ['src/z/**'])];
    const { collisions } = judge({ changed: ['src/own/ok.ts', 'src/a/1.ts', 'src/a/2.ts', 'src/b/x.ts'], others });
    expect(collisions).toEqual([
      { with: { rfc: 12, id: 61 }, status: 'running', files: ['src/a/1.ts', 'src/a/2.ts'] },
      { with: { rfc: 12, id: 63 }, status: 'merged', files: ['src/b/x.ts'] },
    ]);
  });

  it('meets a folder written without /**, whatever the case, and a file that holds * or {', () => {
    const others = [other(61, 'running', ['src/Catalog']), other(63, 'merged', ['src/mail'])];
    const { collisions } = judge({ changed: ['src/catalog/a.ts', 'src/catalog/[id]/*.ts', 'src/MAIL/{x}.ts', 'src/mailbox.ts'], others });
    expect(collisions.map(({ with: { id }, files }) => [id, files])).toEqual([[61, ['src/catalog/a.ts', 'src/catalog/[id]/*.ts']], [63, ['src/MAIL/{x}.ts']]]);
  });

  it('counts everything as covered by a task with no paths', () => {
    expect(judge({ changed: ['src/own/a.ts'], others: [other(61, 'running', [])] }).collisions).toHaveLength(1);
  });
});

describe('a force in a real diff', () => {
  const others = [other(61, 'running', ['src/a/**'])];
  const changed = ['src/a/1.ts'];
  const forced = (extra) => judge({ changed, others, forces: [{ task: 62, over: 61, said: 'Go on.', ...extra }] }).collisions;

  it('does not count a collision with the task that it was forced over', () => {
    expect(forced({})).toEqual([]);
  });

  it('is for that pair, with words, and for that task', () => {
    expect(forced({ over: 99 })).toHaveLength(1);
    expect(forced({ said: '  ' })).toHaveLength(1);
    expect(forced({ task: 70 })).toHaveLength(1);
  });
});

describe('more than one path', () => {
  it('meets a task by any of its paths, and a task is outside only when none of its own paths cover the file', () => {
    const others = [other(61, 'running', ['src/a/**', 'src/b/**'])];
    expect(judge({ changed: ['src/b/1.ts'], others }).collisions).toEqual([{ with: { rfc: 12, id: 61 }, status: 'running', files: ['src/b/1.ts'] }]);
    expect(judge({ changed: ['src/own/x.ts', 'src/two/y.ts', 'src/three/z.ts'], paths: ['src/own/**', 'src/two/**'] }).outside).toEqual(['src/three/z.ts']);
  });
});

describe('a force that the other task recorded', () => {
  const others = [other(61, 'running', ['src/a/**'], { order: '1|2026-01-01T01:00:00.000Z' })];
  const run = (forces) => judge({ changed: ['src/a/1.ts'], others, order: '1|2026-01-01T00:00:00.000Z', forces });

  it('leaves it from the task that waits for this one: it goes on whatever this one does', () => {
    expect(run([]).waiting).toHaveLength(1);
    expect(run([{ task: 61, over: 62, said: 'Go on.' }]).waiting).toEqual([]);
    expect(run([{ task: 61, over: 99, said: 'Go on.' }]).waiting).toHaveLength(1);
    expect(run([{ task: 61, over: 62, said: ' ' }]).waiting).toHaveLength(1);
  });
});

describe('shared files in a real diff', () => {
  const shared = ['package-lock.json'];
  const merged = (id, files) => other(id, 'merged', [`src/m${id}/**`], { sharedChanged: files });

  it('are never outside, and never collide, even with a task that has no paths', () => {
    const result = judge({ changed: ['package-lock.json'], shared, others: [other(61, 'running', [])] });
    expect(result.outside).toEqual([]);
    expect(result.collisions).toEqual([]);
  });

  it('are to be regenerated when a merged task that is not in the branch changed them too', () => {
    const others = [merged(63, ['package-lock.json']), merged(64, ['go.sum'])];
    expect(judge({ changed: ['package-lock.json', 'go.sum'], shared: [...shared, 'go.sum'], others }).regenerate).toEqual([
      { file: 'package-lock.json', by: [{ rfc: 12, id: 63 }] },
      { file: 'go.sum', by: [{ rfc: 12, id: 64 }] },
    ]);
  });

  it('are to be regenerated when the base changed them since the merge base, with no task named when none is known', () => {
    expect(judge({ changed: ['package-lock.json'], shared, baseChanged: ['package-lock.json', 'src/x.ts'] }).regenerate).toEqual([{ file: 'package-lock.json', by: [] }]);
    const others = [merged(63, ['package-lock.json'])];
    expect(judge({ changed: ['package-lock.json'], shared, baseChanged: ['package-lock.json'], others }).regenerate).toEqual([{ file: 'package-lock.json', by: [{ rfc: 12, id: 63 }] }]);
  });

  it('are not listed when only a task that runs changed them, or when the branch did not, or the base did not', () => {
    expect(judge({ changed: ['package-lock.json'], shared, others: [other(61, 'running', ['src/a/**'], { sharedChanged: ['package-lock.json'] })] }).regenerate).toEqual([]);
    expect(judge({ changed: ['src/own/a.ts'], shared, baseChanged: ['package-lock.json'], others: [merged(63, ['package-lock.json'])] }).regenerate).toEqual([]);
    expect(judge({ changed: ['package-lock.json'], shared, baseChanged: ['src/x.ts'] }).regenerate).toEqual([]);
  });
});

describe('which of two running tasks goes on in a real diff', () => {
  const others = [other(61, 'running', ['src/a/**'], { order: '1|2026-01-01T01:00:00.000Z' })];
  const run = (mine) => judge({ changed: ['src/a/1.ts'], others, order: mine });

  it('waits for the one that went first, and is a collision', () => {
    expect(run('1|2026-01-01T02:00:00.000Z').collisions).toHaveLength(1);
    expect(run('1|2026-01-01T02:00:00.000Z').waiting).toEqual([]);
  });

  it('goes on when it went first, and names the one that waits for it', () => {
    const result = run('1|2026-01-01T00:00:00.000Z');
    expect(result.collisions).toEqual([]);
    expect(result.waiting).toEqual([{ with: { rfc: 12, id: 61 }, status: 'running', files: ['src/a/1.ts'] }]);
  });

  it('never goes first over a merged task', () => {
    const result = judge({ changed: ['src/b/1.ts'], others: [other(63, 'merged', ['src/b/**'])], order: '0|2020' });
    expect(result.collisions).toHaveLength(1);
  });
});
