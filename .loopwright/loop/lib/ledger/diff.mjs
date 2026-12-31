/** The files that a branch changed, as the real diff says it, for the commands that must not trust a brief's list of paths. */
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { git } from './git.mjs';

const exists = (root, name) => git(root, ['rev-parse', '--verify', '-q', `${name}^{commit}`]) !== null;

/** `origin/<base>` when there is one: a worktree may have only that, and the local copy may be old. */
export function refOf(root, base) {
  const ref = [`origin/${base}`, base].find((name) => exists(root, name));
  if (ref === undefined) throw new Error(`the base "${base}" is not a branch of this repo, here or on origin`);
  return ref;
}

const fields = (text) => (text ?? '').split('\0').filter(Boolean);

/** Reads `git diff --name-status -z`: a status, then one name, or two for a rename or a copy. */
function namesIn(tokens) {
  const names = [];
  for (let at = 0; at < tokens.length;) {
    const pair = /^[RC]/.test(tokens[at]);
    names.push(...tokens.slice(at + 1, at + (pair ? 3 : 2)));
    at += pair ? 3 : 2;
  }
  return names;
}

/** `{ ref, mergeBase }`: the ref that `base` is here, and where the branch left it. */
function spanOf(root, base) {
  const ref = refOf(root, base);
  const mergeBase = git(root, ['merge-base', 'HEAD', ref]);
  if (mergeBase === null) throw new Error(`HEAD and ${ref} have no commit in common`);
  return { ref, mergeBase };
}

/**
 * The paths that differ between the merge base with `base` and the folder now, sorted: committed
 * or not, and a rename gives both names. A file that git does not know yet counts too.
 */
export function changedFiles(root, base) {
  const { ref, mergeBase } = spanOf(root, base);
  const changed = git(root, ['diff', '--name-status', '-M', '-z', mergeBase]);
  const unknown = git(root, ['ls-files', '-z', '--others', '--exclude-standard']);
  if (changed === null || unknown === null) throw new Error(`git could not tell what changed since ${ref}`);
  return [...new Set([...namesIn(fields(changed)), ...fields(unknown)])].sort();
}

/** The paths that `base`, as it is resolved here, changed since the branch left it: what the branch has not got yet. */
export function changedOnBase(root, base) {
  const { ref, mergeBase } = spanOf(root, base);
  const changed = git(root, ['diff', '--name-status', '-M', '-z', mergeBase, ref]);
  if (changed === null) throw new Error(`git could not tell what ${ref} changed`);
  return [...new Set(namesIn(fields(changed)))].sort();
}

/** The paths that a commit changed against its first parent, sorted, or null when this clone does not have the commit. */
export function changedBy(root, commit) {
  if (!exists(root, commit)) return null;
  const changed = git(root, ['show', '--first-parent', '-m', '--format=', '--name-status', '-M', '-z', commit]);
  if (changed === null) throw new Error(`git could not tell what ${commit} changed`);
  return [...new Set(namesIn(fields(changed)))].sort();
}

/** Whether a shallow clone starts at this commit: git shows such a commit as adding the whole tree, and the clone cannot tell what it changed. */
export function isShallowEdge(root, commit) {
  const full = git(root, ['rev-parse', '--verify', '-q', `${commit}^{commit}`]);
  const file = git(root, ['rev-parse', '--git-path', 'shallow']);
  if (full === null || file === null) return false;
  try {
    return readFileSync(isAbsolute(file) ? file : join(root, file), 'utf8').split('\n').includes(full);
  } catch {
    return false;
  }
}

/** How many parents the commit has: a merge commit has two, a squash or a rebase tip one. */
export const parentsOf = (root, commit) => (git(root, ['rev-list', '--parents', '-n', '1', commit]) ?? '').split(' ').filter(Boolean).length - 1;
