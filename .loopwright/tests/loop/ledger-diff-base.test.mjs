import { describe, it, expect } from 'vitest';
import { changedOnBase } from '../../loop/lib/ledger/diff.mjs';
import { git, makeRepo, writeFiles } from './support.mjs';

const commit = (root, message) => {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
};

describe('the files that the base changed since the branch left it', () => {
  it('are those of every commit that the base got, and not what the branch did', () => {
    const root = makeRepo({ 'keep.txt': 'k', 'lock.json': '1' });
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'mine.txt': 'm' });
    commit(root, 'work');
    git(root, 'checkout', '-q', 'main');
    writeFiles(root, { 'lock.json': '2' });
    commit(root, 'first of the merge');
    writeFiles(root, { 'later.txt': 'l' });
    commit(root, 'second of the merge');
    git(root, 'checkout', '-q', 'task');
    expect(changedOnBase(root, 'main')).toEqual(['later.txt', 'lock.json']);
  });

  it('are none once the branch has the base, and the base may be a branch of another name', () => {
    const root = makeRepo({ 'keep.txt': 'k' });
    git(root, 'branch', '-m', 'main', 'trunk');
    git(root, 'checkout', '-q', '-b', 'task');
    git(root, 'checkout', '-q', 'trunk');
    writeFiles(root, { 'later.txt': 'l' });
    commit(root, 'base moves on');
    git(root, 'checkout', '-q', 'task');
    expect(changedOnBase(root, 'trunk')).toEqual(['later.txt']);
    git(root, 'merge', '-q', 'trunk');
    expect(changedOnBase(root, 'trunk')).toEqual([]);
  });

  it('is an error, with the name, for a base that is not a branch here', () => {
    expect(() => changedOnBase(makeRepo(), 'nope')).toThrow('the base "nope" is not a branch of this repo');
  });
});
