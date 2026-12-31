/** Shared by the tests of `loop worker end`: work that a worker left in its worktree, and the proofs about it. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RFC } from './ledger-support.mjs';
import { git } from './support.mjs';
import { asLeader, listing } from './worker-answer-support.mjs';
import { settingsOf } from './worker-open-support.mjs';

export const END = ['end', 'd1', '--rfc', String(RFC)];
export const EXITED = { status: 'exited', activity: 'exited' };

/** What a worker that died left: a commit of its own, and then a staged file, an edit, a file git does not know and a deleted one. */
export function leaveWork(wt, tag = 'first') {
  writeFileSync(join(wt, `work-${tag}.txt`), 'first\n');
  writeFileSync(join(wt, `gone-${tag}.txt`), 'bye\n');
  git(wt, 'add', '-A');
  git(wt, 'commit', '-q', '-m', 'the worker commit');
  writeFileSync(join(wt, `work-${tag}.txt`), 'first\nedited\n');
  writeFileSync(join(wt, `staged-${tag}.txt`), 'staged\n');
  git(wt, 'add', `staged-${tag}.txt`);
  mkdirSync(join(wt, 'new'), { recursive: true });
  writeFileSync(join(wt, `new/untracked-${tag}.txt`), 'untracked\n');
  rmSync(join(wt, `gone-${tag}.txt`));
}

/** The tree that `git add -A` would commit now, taken in an index of its own so that the worktree is left as it is. */
export function treeNow(cwd) {
  const env = { ...process.env, GIT_INDEX_FILE: join(mkdtempSync(join(tmpdir(), 'lw-index-')), 'index') };
  const run = (...args) => spawnSync('git', args, { cwd, env, encoding: 'utf8' }).stdout.trim();
  run('read-tree', 'HEAD');
  run('add', '-A');
  return run('write-tree');
}

/** The tree of a checkout of `head` once `patch` is applied to it. */
export function treeAfterApply(shop, head, patch) {
  const dir = join(mkdtempSync(join(tmpdir(), 'lw-apply-')), 'tree');
  git(shop.root, 'worktree', 'add', '-q', '--detach', dir, head);
  git(dir, 'apply', patch);
  return treeNow(dir);
}

/** Everything that a refusal must leave as it was: the ledger, the settings file and the worktree. */
export function snapshot(shop, textOf) {
  return { ledger: textOf(shop.root), settings: existsSync(settingsOf(shop)) ? readFileSync(settingsOf(shop), 'utf8') : null, tree: treeNow(shop.wt), status: git(shop.wt, 'status', '--porcelain'), head: git(shop.wt, 'rev-parse', 'HEAD') };
}

/** A worker with work in its worktree, whose session is gone, and `loop worker end` from the main checkout. */
export function deadWorker(shop) {
  leaveWork(shop.wt);
  listing(shop, EXITED);
  return () => asLeader(shop, END);
}
