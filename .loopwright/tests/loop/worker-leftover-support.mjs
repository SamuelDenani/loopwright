/** A repo on the branch of a task with a few committed files, and the proof that a patch makes the same tree. */
import { execFileSync, spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, makeRepo } from './support.mjs';

export const BRANCH = 'task/69-answers';
export const BINARY = Buffer.from([0, 1, 2, 255, 0, 7]);

export function taskRepo() {
  const root = makeRepo({
    'a.txt': 'one\ntwo\n',
    'dir/b.txt': 'b\n',
    'keep sp ace.txt': 'spaced\n',
    'run.sh': 'echo hi\n',
    'old-name.txt': 'rename me, with enough text to be one\n',
    'gone.txt': 'bye\n',
    '.gitignore': 'ignored.log\nrun-folder/\n',
  });
  writeFileSync(join(root, 'bin.dat'), BINARY);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'binary');
  git(root, 'checkout', '-q', '-b', BRANCH);
  return root;
}

export const tmp = () => mkdtempSync(join(tmpdir(), 'lw-leftover-'));

/** The tree that `git add -A` would commit, taken in a copy so that the repo is left as it is. */
export function treeOfCopy(root) {
  const copy = join(tmp(), 'copy');
  cpSync(root, copy, { recursive: true });
  git(copy, 'add', '-A');
  return git(copy, 'write-tree').trim();
}

/** The tree of a clone at the same commit, once `patch` is applied to it. */
export function treeAfterApply(root, patch) {
  const clone = join(tmp(), 'clone');
  git(tmp(), 'clone', '-q', root, clone);
  git(clone, 'apply', patch);
  git(clone, 'add', '-A');
  return git(clone, 'write-tree').trim();
}

const attempt = (root, ...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });

/** A branch `side` that edits a.txt one way and the task branch another, so that what touches both stops half done. */
export function clash(root) {
  git(root, 'checkout', '-q', '-b', 'side', 'HEAD');
  writeFileSync(join(root, 'a.txt'), 'side\n');
  git(root, 'commit', '-qam', 'side');
  git(root, 'checkout', '-q', BRANCH);
  writeFileSync(join(root, 'a.txt'), 'task\n');
  git(root, 'commit', '-qam', 'task');
  writeFileSync(join(root, 'a.txt'), 'task\nlater\n');
  git(root, 'commit', '-qam', 'later');
}

export const stopsHalfDone = (root, ...args) => {
  clash(root);
  expect(attempt(root, ...args).status).not.toBe(0);
};

/** The env of a person whose global git config is `config`, and no other. */
export function envWith(config) {
  const file = join(tmp(), 'gitconfig');
  writeFileSync(file, config);
  return { ...process.env, GIT_CONFIG_GLOBAL: file, GIT_CONFIG_NOSYSTEM: '1' };
}

/** An env with a `git` first on the PATH that runs the real one, and then `after` (shell) when its words include `word`. */
function gitWrapped(word, { before = '', after = '' }) {
  const bin = tmp();
  const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  const script = `#!/bin/sh\nfor w in "$@"; do if [ "$w" = ${word} ]; then found=1; fi; done\n${before}\n${real} "$@"; code=$?\nif [ -n "$found" ] && [ $code -eq 0 ]; then ${after || ':'}; fi\nexit $code\n`;
  writeFileSync(join(bin, 'git'), script, { mode: 0o755 });
  return { ...process.env, PATH: `${bin}:${process.env.PATH}` };
}

/** A `git` that fails `apply` and runs the real one for everything else. */
export const gitThatCannotApply = () => gitWrapped('apply', { before: 'if [ -n "$found" ]; then exit 1; fi' });

/** A `git` that, once `apply` has worked, writes a file in the worktree: the work changed after it was proven. */
export const gitThatWritesAfterApply = () => gitWrapped('apply', { after: 'echo late >> late.txt' });

/** A submodule `sub` of the repo, committed, from a repo of its own. */
export function addSubmodule(root) {
  const source = makeRepo({ 'lib.txt': 'lib\n' });
  git(root, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', source, 'sub');
  git(root, 'commit', '-qm', 'sub');
}

/** Paths that are in conflict in the index, with no merge or rebase to say so. */
export function conflictPaths(root) {
  const blob = git(root, 'hash-object', '-w', 'a.txt').trim();
  const input = `100644 ${blob} 1\ta.txt\n100644 ${blob} 2\ta.txt\n`;
  const { status } = spawnSync('git', ['update-index', '--index-info'], { cwd: root, input });
  expect(status).toBe(0);
}
