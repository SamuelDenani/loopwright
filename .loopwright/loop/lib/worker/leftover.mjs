/**
 * What a worker that is gone had not committed: saved as a patch, and the worktree put back on its last commit. The
 * patch is made and proven in scratch indexes, so that the worktree is not touched until the proof holds: applied on
 * the last commit, it has to give the tree that `git add -A` would commit now. No stash, which every worktree shares.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse, relative, resolve } from 'node:path';
import { keepAnswer } from './keep-answer.mjs';

// What git leaves in its folder while one of its commands waits for a person.
const HALF_DONE = [['MERGE_HEAD', 'merge'], ['rebase-merge', 'rebase'], ['rebase-apply', 'rebase'], ['CHERRY_PICK_HEAD', 'cherry-pick'], ['REVERT_HEAD', 'revert']];

const run = (cwd, env, args) => {
  // A person's `submodule.recurse` would send reset and read-tree into the submodules, and what is in them is not ours to touch.
  const { status, stdout, stderr, error } = spawnSync('git', ['-c', 'submodule.recurse=false', ...args], { cwd, env, maxBuffer: 1 << 30 });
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
  const diff = must(cwd, own, ['diff', '--cached', '--binary', '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/', 'HEAD']);
  return { tree: must(cwd, own, ['write-tree']).toString().trim(), diff };
}

/** The patch on disk applied on the last commit, in an index of its own, has to give `tree`. */
function prove(cwd, env, scratch, patch, tree) {
  const own = { ...env, GIT_INDEX_FILE: join(scratch, 'proof') };
  must(cwd, own, ['read-tree', 'HEAD']);
  must(cwd, own, ['apply', '--cached', '--whitespace=nowarn', patch]);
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

/** Every path that is not clean, untracked files one by one; a repository inside this one is a single path that ends in a slash. */
function dirtyPaths(cwd, env) {
  const tokens = must(cwd, env, ['status', '--porcelain', '-z', '--untracked-files=all']).toString().split('\0').filter(Boolean);
  const paths = [];
  for (let at = 0; at < tokens.length; at += 1) {
    paths.push(tokens[at].slice(3));
    // A rename or a copy is followed by the name it came from, which has no status of its own.
    if (/^[RC]|^.[RC]/.test(tokens[at])) at += 1;
  }
  return paths;
}

/** The dirty paths that are a repository of their own: a submodule, or a folder with a .git that this one does not track. */
function nestedRepos(cwd, env, paths) {
  const links = [['ls-files', '-s'], ['ls-tree', '-r', 'HEAD']]
    .flatMap((args) => must(cwd, env, [...args, '-z']).toString().split('\0'))
    .flatMap((entry) => (entry.startsWith('160000 ') ? [entry.slice(entry.indexOf('\t') + 1)] : []));
  return paths.filter((path) => path.endsWith('/') || links.includes(path));
}

/** The first of `patch`, `name.2.ext`, `name.3.ext`... that is free, and kept there whole: a patch of an earlier call is never replaced. */
function keep(cwd, env, patch, diff) {
  const { dir, name, ext } = parse(resolve(patch));
  const realDir = realpathSync(dir);
  for (let n = 1; ; n += 1) {
    const base = n === 1 ? `${name}${ext}` : `${name}.${n}${ext}`;
    checkPlace(cwd, env, join(realDir, base));
    if (keepAnswer(join(dir, base), diff)) return join(dir, base);
  }
}

/** The sentence for dirty paths that are a repository of their own, or null. */
function nestedWhy(cwd, env, dirty) {
  const nested = nestedRepos(cwd, env, dirty);
  if (nested.length === 0) return null;
  return `${nested.join(', ')} in ${cwd} ${nested.length > 1 ? 'are repositories' : 'is a repository'} of their own, and a patch of this one cannot hold what is in them. Commit it inside (git -C <folder> add -A, then git -C <folder> commit), or move the folder out of ${cwd}, then run this again. Nothing was touched.`;
}

/**
 * Why `saveLeftover` would refuse, or null, and nothing is touched: the checks that can say no, for a caller that has
 * something to do first (kill the session) and must not do it for a save that is refused. `patch`: where it would go.
 */
export function leftoverProblem({ cwd, branch, patch, env = process.env }) {
  const why = refusal(cwd, env, branch);
  if (why) return why;
  const dirty = dirtyPaths(cwd, env);
  if (dirty.length === 0) return null;
  const nested = nestedWhy(cwd, env, dirty);
  if (nested) return nested;
  try {
    // The run folder may not be there yet, so the path is taken from the worktree as git names it.
    checkPlace(cwd, env, join(realpathSync(cwd), relative(resolve(cwd), resolve(patch))));
  } catch (error) {
    return error.message;
  }
  return null;
}

/** The patch of an earlier call that is newest in `dir`, or null: `left.patch`, `left.2.patch`... */
export function newestPatch(dir) {
  if (!existsSync(dir)) return null;
  const made = readdirSync(dir).filter((name) => /^left(\.\d+)?\.patch$/.test(name)).map((name) => ({ name, at: statSync(join(dir, name)).mtimeMs }));
  made.sort((a, b) => b.at - a.at || b.name.localeCompare(a.name, 'en', { numeric: true }));
  return made.length === 0 ? null : join(dir, made[0].name);
}

/**
 * `cwd`: a git worktree with `branch` checked out. Saves what is not committed as a patch at `patch`, or at the next
 * free `name.2.ext` when an earlier patch is there, and puts the worktree back on its last commit. `{ patch, head }`:
 * `patch` is null, and no file is written, for a clean tree. Throws, having reset nothing, when the worktree cannot be
 * put back or the patch cannot be written and proven.
 */
export function saveLeftover({ cwd, branch, patch, env = process.env }) {
  const why = refusal(cwd, env, branch);
  if (why) throw new Error(why);
  const head = must(cwd, env, ['rev-parse', 'HEAD']).toString().trim();
  const dirty = dirtyPaths(cwd, env);
  if (dirty.length === 0) return { patch: null, head };
  const nested = nestedWhy(cwd, env, dirty);
  if (nested) throw new Error(nested);
  mkdirSync(resolve(patch, '..'), { recursive: true });
  const scratch = mkdtempSync(join(tmpdir(), 'leftover-'));
  let made = null;
  try {
    const { tree, diff } = snapshot(cwd, env, scratch);
    made = keep(cwd, env, patch, diff);
    prove(cwd, env, scratch, made, tree);
    // shortcut: a file written after this second look and before the reset is lost; a worker that is gone writes nothing, upgrade with a lock if one ever does.
    if (snapshot(cwd, env, scratch).tree !== tree) throw new Error('the worktree changed while the patch was made');
  } catch (error) {
    // Only a file that this call made: an earlier patch may be the one copy of an earlier worker's work.
    if (made !== null) rmSync(made, { force: true });
    throw new Error(`${error.message}. The worktree was not reset, and no patch was kept by this call.`, { cause: error });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  must(cwd, env, ['reset', '--hard', 'HEAD']);
  must(cwd, env, ['clean', '-fd']);
  if (dirtyPaths(cwd, env).length > 0) throw new Error(`${cwd} is still not clean after the reset; the patch is at ${made}. Look at git status.`);
  return { patch: made, head };
}
