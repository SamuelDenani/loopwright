/** The few things the ledger asks git. A missing answer is null; git that cannot run at all throws. */
import { spawnSync } from 'node:child_process';

export function git(root, args) {
  const { status, stdout, error } = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (error) throw error;
  // Only the last line break is cut: a name or a status code may begin with a space.
  return status === 0 ? stdout.replace(/\r?\n$/, '') : null;
}

/** The commit of the worktree. */
export function headOf(root) {
  const head = git(root, ['rev-parse', 'HEAD']);
  if (head === null) throw new Error(`${root} has no commit to record: git rev-parse HEAD failed`);
  return head;
}

/** The default branch of origin, without `origin/`, or null when this repo has none to read. */
export const defaultBranch = (root) => git(root, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])?.replace(/^origin\//, '') ?? null;

/** Whether `name` can be the name of a branch: one that git accepts as it is written, that no command takes for an option, and that is not a name for HEAD (`@`). */
export function isBranch(root, name) {
  return !name.startsWith('-') && name !== '@' && name !== 'HEAD' && git(root, ['check-ref-format', '--branch', name]) === name;
}

/** The paths that `git status` shows as not clean, names only: a rename gives both of its names. */
export function dirtyFiles(root) {
  const text = git(root, ['status', '--porcelain', '-z', '--untracked-files=all']);
  if (text === null) throw new Error(`git status failed in ${root}`);
  const tokens = text.split('\0').filter(Boolean);
  const names = [];
  for (let at = 0; at < tokens.length; at += 1) {
    names.push(tokens[at].slice(3));
    // A rename or a copy is followed by the name it came from, with no status of its own.
    if (/^[RC]|^.[RC]/.test(tokens[at])) names.push(tokens[++at]);
  }
  return [...new Set(names)];
}
