/** The few things the ledger asks git. A missing answer is null; git that cannot run at all throws. */
import { spawnSync } from 'node:child_process';

export function git(root, args) {
  const { status, stdout, error } = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (error) throw error;
  return status === 0 ? stdout.trim() : null;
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
