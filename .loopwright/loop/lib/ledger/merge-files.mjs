/** The files of a merged task: those of its commit against the first parent, and those that the PR was recorded with. */
import { changedBy, parentsOf } from './diff.mjs';

/**
 * `{ files, missing, oneCommit }`. `missing` is a commit that this clone does not have. `oneCommit` is a
 * commit with at most one parent and no recorded files: a rebase merge records only its tip.
 */
export function mergeFiles(root, { commit, files = [] }) {
  const changed = changedBy(root, commit);
  return {
    files: [...new Set([...(changed ?? []), ...files])].sort(),
    missing: changed === null,
    oneCommit: changed !== null && files.length === 0 && parentsOf(root, commit) <= 1,
  };
}
