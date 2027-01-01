import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { saveLeftover } from '../../loop/lib/worker/leftover.mjs';
import { git, writeFiles } from './support.mjs';
import { BRANCH, conflictPaths, gitThatCannotApply, stopsHalfDone, taskRepo, tmp } from './worker-leftover-support.mjs';

// Whatever is refused leaves the work exactly where it was: the edit is in the file, and no patch exists.
function untouched(root, patch) {
  expect(readFileSync(join(root, 'dirty.txt'), 'utf8')).toBe('not committed\n');
  expect(git(root, 'status', '--porcelain')).toContain('dirty.txt');
  expect(existsSync(patch)).toBe(false);
}
const dirty = (root) => writeFiles(root, { 'dirty.txt': 'not committed\n' });

describe('a worktree that is not put back', () => {
  it('refuses a HEAD on another branch, and names both', () => {
    const root = taskRepo();
    git(root, 'checkout', '-q', '-b', 'other');
    dirty(root);
    const patch = join(tmp(), 'left.patch');
    expect(() => saveLeftover({ cwd: root, branch: BRANCH, patch })).toThrow(/on other, not on task\/69-answers/);
    untouched(root, patch);
  });

  it('refuses a detached HEAD', () => {
    const root = taskRepo();
    git(root, 'checkout', '-q', '--detach');
    dirty(root);
    const patch = join(tmp(), 'left.patch');
    expect(() => saveLeftover({ cwd: root, branch: BRANCH, patch })).toThrow(/detached/);
    untouched(root, patch);
  });

});

describe('a worktree that is in the middle of something', () => {
  it('refuses paths that are in conflict, with no merge or rebase to say so', () => {
    const root = taskRepo();
    conflictPaths(root);
    dirty(root);
    const patch = join(tmp(), 'left.patch');
    expect(() => saveLeftover({ cwd: root, branch: BRANCH, patch })).toThrow(/conflicts/);
    untouched(root, patch);
  });

  it.each([
    ['a merge', ['merge', 'side'], /merge/],
    ['a rebase', ['rebase', 'side'], /rebase/],
    ['a rebase that applies patches', ['rebase', '--apply', 'side'], /rebase/],
    ['a cherry-pick', ['cherry-pick', 'side'], /cherry-pick/],
    ['a revert', ['revert', 'HEAD~1'], /revert/],
  ])('refuses %s that stopped half done, by what git left, and not as a detached HEAD', (_, args, said) => {
    const root = taskRepo();
    stopsHalfDone(root, ...args);
    dirty(root);
    const patch = join(tmp(), 'left.patch');
    expect(() => saveLeftover({ cwd: root, branch: BRANCH, patch })).toThrow(said);
    expect(() => saveLeftover({ cwd: root, branch: BRANCH, patch })).toThrow(/half done/);
    untouched(root, patch);
  });

});

describe('a patch that is not kept', () => {
  it('resets nothing when the patch cannot be written', () => {
    const root = taskRepo();
    dirty(root);
    const blocker = join(tmp(), 'blocker');
    writeFileSync(blocker, 'a file where a folder should be');
    const patch = join(blocker, 'left.patch');
    expect(() => saveLeftover({ cwd: root, branch: BRANCH, patch })).toThrow();
    untouched(root, patch);
  });

  it('resets nothing, and keeps no patch, when the patch cannot be proven to apply', () => {
    const root = taskRepo();
    dirty(root);
    const patch = join(tmp(), 'left.patch');
    expect(() => saveLeftover({ cwd: root, branch: BRANCH, patch, env: gitThatCannotApply() })).toThrow(/apply/);
    untouched(root, patch);
  });

  it('refuses a patch inside the worktree where git does not ignore it, which the clean would delete', () => {
    const root = taskRepo();
    dirty(root);
    const patch = join(root, 'left.patch');
    expect(() => saveLeftover({ cwd: root, branch: BRANCH, patch })).toThrow(/ignore/);
    untouched(root, patch);
  });
});
