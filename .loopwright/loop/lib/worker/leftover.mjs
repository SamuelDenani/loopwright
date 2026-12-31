/**
 * What a worker that is gone had not committed: saved as a patch, and the worktree put back on its last commit. The
 * patch is made and proven in scratch indexes, so that the worktree is not touched until the proof holds: applied on
 * the last commit, it has to give the tree that `git add -A` would commit now. No stash, which every worktree shares.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';

// What git leaves in its folder while one of its commands waits for a person.
const HALF_DONE = [['MERGE_HEAD', 'merge'], ['rebase-merge', 'rebase'], ['rebase-apply', 'rebase'], ['CHERRY_PICK_HEAD', 'cherry-pick'], ['REVERT_HEAD', 'revert']];

const run = (cwd, env, args) => {
  const { status, stdout, stderr, error } = spawnSync('git', args, { cwd, env, maxBuffer: 1 << 30 });
  if (error) throw error;
  return { ok: status === 0, out: stdout, err: stderr.toString().trim() };
};

function must(cwd, env, args) {
  const { ok, out, err } = run(cwd, env, args);
  if (!ok) throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${err}`);
  return out;
}

/** Why the worktree cannot be put back, or null. */
function refusal(cwd, env, branch) {
  const half = HALF_DONE.find(([name]) => existsSync(resolve(cwd, must(cwd, env, ['rev-parse', '--git-path', name]).toString().trim())));
  if (half) return `a ${half[1]} is half done in ${cwd}: finish it or abort it with git ${half[1]} --abort, then run this again.`;
  const current = run(cwd, env, ['symbolic-ref', '-q', '--short', 'HEAD']);
  const on = current.ok ? current.out.toString().trim() : null;
  if (on !== branch) return `HEAD of ${cwd} is ${on === null ? 'detached' : `on ${on}`}, not on ${branch}: the work is not where it was left. Check out ${branch} yourself, or tell the person.`;
  if (must(cwd, env, ['ls-files', '-u']).length > 0) return `${cwd} has paths with conflicts: resolve them or abort what made them, then run this again.`;
  return null;
}

/** The tree of the worktree as it is now, and the patch from the last commit to it, from an index of its own. */
function snapshot(cwd, env, scratch) {
  const own = { ...env, GIT_INDEX_FILE: join(scratch, 'now') };
  must(cwd, own, ['read-tree', 'HEAD']);
  must(cwd, own, ['add', '-A']);
  const diff = must(cwd, own, ['diff', '--cached', '--binary', '--no-renames', '--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', 'HEAD']);
  return { tree: must(cwd, own, ['write-tree']).toString().trim(), diff };
}

function write(path, bytes) {
  const partial = `${path}.${process.pid}.tmp`;
  writeFileSync(partial, bytes);
  renameSync(partial, path);
}

/** The patch on disk applied on the last commit, in an index of its own, has to give `tree`. */
function prove(cwd, env, scratch, patch, tree) {
  const own = { ...env, GIT_INDEX_FILE: join(scratch, 'proof') };
  must(cwd, own, ['read-tree', 'HEAD']);
  must(cwd, own, ['apply', '--cached', patch]);
  if (must(cwd, own, ['write-tree']).toString().trim() !== tree) throw new Error(`the patch ${patch} does not give the tree of the worktree.`);
}

/** A patch inside the worktree has to be where git ignores it, or the clean takes it away with the rest. */
function checkPlace(cwd, env, patch) {
  const top = realpathSync(must(cwd, env, ['rev-parse', '--show-toplevel']).toString().trim());
  const inside = relative(top, patch);
  if (!inside.startsWith('..') && !run(cwd, env, ['check-ignore', '-q', inside]).ok) {
    throw new Error(`${patch} is inside ${top} and git does not ignore it, so putting the worktree back would delete it. Keep the patch in a folder that .gitignore or .git/info/exclude names, or outside the worktree.`);
  }
}

/**
 * `cwd`: a git worktree with `branch` checked out. Saves what is not committed as a patch at `patch`, and puts the
 * worktree back on its last commit. `{ patch, head }`: `patch` is null, and no file is written, for a clean tree.
 * Throws, having reset nothing, when the worktree cannot be put back or the patch cannot be written and proven.
 */
export function saveLeftover({ cwd, branch, patch, env = process.env }) {
  const why = refusal(cwd, env, branch);
  if (why) throw new Error(why);
  const head = must(cwd, env, ['rev-parse', 'HEAD']).toString().trim();
  if (must(cwd, env, ['status', '--porcelain']).length === 0) return { patch: null, head };
  mkdirSync(resolve(patch, '..'), { recursive: true });
  const file = join(realpathSync(resolve(patch, '..')), basename(patch));
  checkPlace(cwd, env, file);
  const scratch = mkdtempSync(join(tmpdir(), 'leftover-'));
  try {
    const { tree, diff } = snapshot(cwd, env, scratch);
    write(file, diff);
    prove(cwd, env, scratch, file, tree);
  } catch (error) {
    rmSync(file, { force: true });
    throw new Error(`${error.message}. The worktree was not reset, and no patch was kept.`, { cause: error });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  must(cwd, env, ['reset', '--hard', 'HEAD']);
  must(cwd, env, ['clean', '-fd']);
  if (must(cwd, env, ['status', '--porcelain']).length > 0) throw new Error(`${cwd} is still not clean after the reset; the patch is at ${patch}. Look at git status.`);
  return { patch, head };
}
