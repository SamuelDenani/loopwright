import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { saveLeftover } from '../../loop/lib/worker/leftover.mjs';
import { git, writeFiles } from './support.mjs';
import { BRANCH, addSubmodule, envWith, gitThatCannotApply, gitThatWritesAfterApply, taskRepo, tmp, treeAfterApply, treeOfCopy } from './worker-leftover-support.mjs';

const save = (root, patch, env) => saveLeftover({ cwd: root, branch: BRANCH, patch, env });
const edit = (root, text) => writeFiles(root, { 'a.txt': text });

describe('a patch that is already there', () => {
  it('is never replaced: the next call takes the next free name, and says it', () => {
    const root = taskRepo();
    const patch = join(tmp(), 'run', 'left.patch');
    edit(root, 'first\n');
    expect(save(root, patch).patch).toBe(patch);
    const first = readFileSync(patch, 'utf8');
    edit(root, 'second\n');
    expect(save(root, patch).patch).toBe(patch.replace('left.patch', 'left.2.patch'));
    edit(root, 'third\n');
    expect(save(root, patch).patch).toBe(patch.replace('left.patch', 'left.3.patch'));
    expect(readFileSync(patch, 'utf8')).toBe(first);
    expect(readFileSync(patch.replace('left.patch', 'left.2.patch'), 'utf8')).toContain('+second');
    expect(git(root, 'status', '--porcelain')).toBe('');
  });

  it('stays whole when the call after it fails, and when the tree is clean', () => {
    const root = taskRepo();
    const patch = join(tmp(), 'left.patch');
    edit(root, 'first\n');
    save(root, patch);
    const first = readFileSync(patch, 'utf8');
    edit(root, 'second\n');
    expect(() => save(root, patch, gitThatCannotApply())).toThrow(/apply/);
    expect(readFileSync(patch, 'utf8')).toBe(first);
    expect(existsSync(patch.replace('left.patch', 'left.2.patch'))).toBe(false);
    git(root, 'checkout', '-q', '--', 'a.txt');
    expect(save(root, patch).patch).toBeNull();
    expect(readFileSync(patch, 'utf8')).toBe(first);
  });
});

const recurse = () => envWith('[submodule]\n recurse=true\n');
const inside = (root) => { writeFiles(root, { 'dirty.txt': 'outer\n' }); };
const nested = (root) => { git(root, 'init', '-q', 'nested'); git(join(root, 'nested'), 'config', 'user.name', 't'); };
const ROWS = [
  ['a submodule with a file edited inside', (root) => { addSubmodule(root); writeFiles(root, { 'sub/lib.txt': 'edited inside\n' }); }, 'sub/lib.txt'],
  ['a submodule with a file that is not tracked inside', (root) => { addSubmodule(root); writeFiles(root, { 'sub/loose.txt': 'loose\n' }); }, 'sub/loose.txt'],
  ['a submodule on a commit that the repo does not name', (root) => {
    addSubmodule(root);
    writeFiles(root, { 'sub/more.txt': 'more\n' });
    git(join(root, 'sub'), 'add', '-A');
    git(join(root, 'sub'), '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'more');
  }, 'sub/more.txt'],
  ['a git repository that is not tracked', (root) => { nested(root); writeFiles(root, { 'nested/work.txt': 'work\n' }); }, 'nested/work.txt'],
  ['a git repository that is not tracked and has no change', (root) => { nested(root); }, 'nested/.git/config'],
];

describe('a repository inside the worktree', () => {
  it.each(ROWS)('refuses %s, before anything is touched, naming where to commit', (_, make, kept) => {
    const root = taskRepo();
    make(root);
    inside(root);
    const patch = join(tmp(), 'left.patch');
    const before = git(root, 'status', '--porcelain');
    expect(() => save(root, patch, recurse())).toThrow(/repository of their own|repository of its own/);
    expect(() => save(root, patch, recurse())).toThrow(/git -C <folder> commit/);
    expect(existsSync(join(root, kept))).toBe(true);
    expect(readFileSync(join(root, 'dirty.txt'), 'utf8')).toBe('outer\n');
    expect(git(root, 'status', '--porcelain')).toBe(before);
    expect(existsSync(patch)).toBe(false);
  });

  it('names the folder', () => {
    const root = taskRepo();
    addSubmodule(root);
    writeFiles(root, { 'sub/lib.txt': 'edited inside\n' });
    expect(() => save(root, join(tmp(), 'left.patch'))).toThrow(/\bsub\b/);
  });

  it('leaves a submodule that is clean alone, with the setting that makes git reset inside it', () => {
    const root = taskRepo();
    addSubmodule(root);
    edit(root, 'outer change\n');
    const patch = join(tmp(), 'left.patch');
    expect(save(root, patch, recurse()).patch).toBe(patch);
    expect(readFileSync(join(root, 'sub', 'lib.txt'), 'utf8')).toBe('lib\n');
    expect(git(root, 'status', '--porcelain')).toBe('');
  });
});

describe('work in a submodule that git has been told to ignore', () => {
  it('is not reset, not even with the setting that makes git reset inside submodules', () => {
    const root = taskRepo();
    addSubmodule(root);
    git(root, 'config', 'submodule.sub.ignore', 'all');
    writeFiles(root, { 'sub/lib.txt': 'work that status does not show\n' });
    edit(root, 'outer change\n');
    save(root, join(tmp(), 'left.patch'), envWith('[submodule]\n recurse=true\n'));
    expect(readFileSync(join(root, 'sub', 'lib.txt'), 'utf8')).toBe('work that status does not show\n');
  });
});

describe('the worktree changing while the patch is made', () => {
  it('refuses, and resets nothing, when it is not the tree that was proven', () => {
    const root = taskRepo();
    edit(root, 'work\n');
    const patch = join(tmp(), 'left.patch');
    expect(() => save(root, patch, gitThatWritesAfterApply())).toThrow(/changed while the patch was made/);
    expect(readFileSync(join(root, 'late.txt'), 'utf8')).toBe('late\n');
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('work\n');
    expect(existsSync(patch)).toBe(false);
  });
});

describe('the git config of a person', () => {
  const CONFIGS = [
    ['color.ui=always', '[color]\n ui=always\n'],
    ['apply.whitespace=error', '[apply]\n whitespace=error\n'],
    ['diff.noprefix', '[diff]\n noprefix=true\n'],
    ['diff.mnemonicPrefix', '[diff]\n mnemonicPrefix=true\n'],
    ['diff.external', '[diff]\n external=/usr/bin/false\n'],
    ['status.showUntrackedFiles=no', '[status]\n showUntrackedFiles=no\n'],
    ['all of them', '[color]\n ui=always\n[apply]\n whitespace=error\n[diff]\n noprefix=true\n external=/usr/bin/false\n[status]\n showUntrackedFiles=no\n'],
  ];
  const work = (root) => {
    edit(root, 'one  \ntwo\t\n');
    writeFiles(root, { 'loose.txt': 'trailing   \n' });
  };

  it.each(CONFIGS)('does not stop the patch, with %s', (_, config) => {
    const root = taskRepo();
    work(root);
    const expected = treeOfCopy(root);
    const patch = join(tmp(), 'left.patch');
    expect(save(root, patch, envWith(config)).patch).toBe(patch);
    expect(git(root, 'status', '--porcelain')).toBe('');
    expect(treeAfterApply(root, patch)).toBe(expected);
  });

  it('sees a worktree that has only files that are not tracked, with status.showUntrackedFiles=no', () => {
    const root = taskRepo();
    writeFiles(root, { 'only/loose.txt': 'loose\n' });
    const patch = join(tmp(), 'left.patch');
    expect(save(root, patch, envWith('[status]\n showUntrackedFiles=no\n')).patch).toBe(patch);
    expect(existsSync(join(root, 'only'))).toBe(false);
  });
});
