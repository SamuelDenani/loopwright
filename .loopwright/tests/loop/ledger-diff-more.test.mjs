import { describe, it, expect } from 'vitest';
import { renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { changedFiles, changedOnBase } from '../../loop/lib/ledger/diff.mjs';
import { git, makeRepo, writeFiles } from './support.mjs';
import { commit } from './ready-support.mjs';

describe('the files that a branch changed, read from what git prints', () => {
  it('go on after a rename, so that the path that follows it is not taken for a status', () => {
    const root = makeRepo({ 'a/file.txt': 'the same text in a file\n'.repeat(5), 'z.txt': 'z', 'gone.txt': 'g' });
    git(root, 'checkout', '-q', '-b', 'task');
    renameSync(join(root, 'a/file.txt'), join(root, 'b-file.txt'));
    writeFiles(root, { 'z.txt': 'z2' });
    rmSync(join(root, 'gone.txt'));
    commit(root, {}, 'move, edit and delete');
    expect(changedFiles(root, 'main')).toEqual(['a/file.txt', 'b-file.txt', 'gone.txt', 'z.txt']);
  });

  it('are in order, whether git named them as changed or as not known', () => {
    const root = makeRepo({ 'm.txt': 'm' });
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'z.txt': 'z' });
    commit(root, {}, 'z');
    writeFiles(root, { 'a.txt': 'a', 'm.txt': 'm2' });
    expect(changedFiles(root, 'main')).toEqual(['a.txt', 'm.txt', 'z.txt']);
  });

  it('keep a space that begins a name, and are not told for a branch that has nothing in common with its base', () => {
    const root = makeRepo({ 'a.txt': 'a' });
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { ' lead.txt': 'x' });
    expect(changedFiles(root, 'main')).toEqual([' lead.txt']);
    git(root, 'checkout', '-q', '--orphan', 'island');
    commit(root, {}, 'a history of its own');
    expect(() => changedFiles(root, 'main')).toThrow(/HEAD and main have no commit in common/);
  });
});

describe('what the base changed since the branch left it, read with the same git', () => {
  it('names both sides of a rename and a name that begins with a space, in order, and nothing of the branch itself', () => {
    const root = makeRepo({ 'a/file.txt': 'the same text in a file\n'.repeat(5), 'mine.txt': 'm' });
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'mine.txt': 'm2' });
    commit(root, {}, 'mine');
    git(root, 'checkout', '-q', 'main');
    renameSync(join(root, 'a/file.txt'), join(root, 'b-file.txt'));
    writeFiles(root, { ' lead.txt': 'x' });
    commit(root, {}, 'base moves on');
    git(root, 'checkout', '-q', 'task');
    expect(changedOnBase(root, 'main')).toEqual([' lead.txt', 'a/file.txt', 'b-file.txt']);
  });
});
