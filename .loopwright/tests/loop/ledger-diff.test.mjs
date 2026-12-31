import { describe, it, expect } from 'vitest';
import { renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { changedFiles } from '../../loop/lib/ledger/diff.mjs';
import { git, makeRepo, writeFiles } from './support.mjs';

const commit = (root, message) => {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
};

describe('the files that a branch changed', () => {
  it('are those of the branch against the merge base, with a new, a changed and a deleted file, and not what the base got after', () => {
    const root = makeRepo({ 'keep.txt': 'k', 'edit.txt': 'a', 'gone.txt': 'g' });
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'dir/new.txt': 'n', 'edit.txt': 'b' });
    rmSync(join(root, 'gone.txt'));
    commit(root, 'work');
    git(root, 'checkout', '-q', 'main');
    writeFiles(root, { 'later.txt': 'l' });
    commit(root, 'base moves on');
    git(root, 'checkout', '-q', 'task');
    expect(changedFiles(root, 'main')).toEqual(['dir/new.txt', 'edit.txt', 'gone.txt']);
  });

  it('name both sides of a rename, so that the area that lost the file is told too', () => {
    const root = makeRepo({ 'a/file.txt': 'the same text in a file\n'.repeat(5) });
    git(root, 'checkout', '-q', '-b', 'task');
    renameSync(join(root, 'a/file.txt'), join(root, 'b-file.txt'));
    commit(root, 'move');
    expect(changedFiles(root, 'main')).toEqual(['a/file.txt', 'b-file.txt']);
  });
});

describe('the files that a branch changed, beyond its commits', () => {
  it('include what is not committed yet, a staged change, an edit and a file that git does not know', () => {
    const root = makeRepo({ 'a.txt': 'a', 'b.txt': 'b' });
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'a.txt': 'a2', 'c.txt': 'c' });
    git(root, 'add', 'a.txt');
    writeFiles(root, { 'b.txt': 'b2', 'd.txt': 'd' });
    expect(changedFiles(root, 'main')).toEqual(['a.txt', 'b.txt', 'c.txt', 'd.txt']);
  });

  it('are a path with a space or an accent as it is, not quoted by git', () => {
    const root = makeRepo({});
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'src/é a.txt': 'x' });
    commit(root, 'odd name');
    expect(changedFiles(root, 'main')).toEqual(['src/é a.txt']);
  });

  it('are none on the base itself', () => {
    expect(changedFiles(makeRepo({ 'a.txt': 'a' }), 'main')).toEqual([]);
  });
});

describe('the base of the files that a branch changed', () => {
  it('are read against origin/<base> when it exists, since a worktree may have only that one, or an old local copy', () => {
    const root = makeRepo({ 'a.txt': 'a' });
    writeFiles(root, { 'x.txt': 'x' });
    commit(root, 'what origin has');
    git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(root, 'checkout', '-q', '-b', 'task');
    git(root, 'branch', '-f', 'main', 'HEAD~1');
    writeFiles(root, { 't.txt': 't' });
    commit(root, 'work');
    expect(changedFiles(root, 'main')).toEqual(['t.txt']);
  });

  it('are read from a base that exists only as origin/<base>', () => {
    const root = makeRepo({ 'a.txt': 'a' });
    git(root, 'update-ref', 'refs/remotes/origin/feat', 'HEAD');
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 't.txt': 't' });
    commit(root, 'work');
    expect(changedFiles(root, 'feat')).toEqual(['t.txt']);
  });

  it('cannot be told when the base is nowhere, and the error names it', () => {
    expect(() => changedFiles(makeRepo({}), 'nowhere')).toThrow(/nowhere/);
  });
});
