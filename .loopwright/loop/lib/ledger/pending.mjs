/** Merged tasks whose merge is not in this branch yet: the ones whose paths a real diff can still collide with. */
import { git } from './git.mjs';

const filesOf = (text) => (text ?? '').split('\0').filter(Boolean);

/**
 * `merged` is `[{ rfc, id, paths, commit, files }]`, `files` being those that the PR was recorded with. A merge that `HEAD` has is in the branch already and counts for
 * nothing. A commit that this repo does not have counts, since it cannot be said to be in the branch.
 * Each one gains `status: 'merged'` and `sharedChanged`, the shared files that the merge changed.
 */
export function pendingOf(root, merged, shared) {
  return merged.filter(({ commit }) => git(root, ['merge-base', '--is-ancestor', commit, 'HEAD']) === null)
    .map((task) => ({ ...task, status: 'merged', sharedChanged: [...new Set([...filesOf(git(root, ['diff', '--name-only', '-z', `${task.commit}^`, task.commit])), ...(task.files ?? [])])].filter((file) => shared.includes(file)) }));
}
