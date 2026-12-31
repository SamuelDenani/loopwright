/** The files of a merged task: those of its commit against the first parent, and those that the PR was recorded with. */
import { changedBy, isShallowEdge, parentsOf } from './diff.mjs';

/**
 * `{ files, missing, shallow, oneCommit }`. `missing` is a commit that this clone cannot tell the files of: one that it does not
 * have, or, with `shallow`, one where a shallow clone starts. `oneCommit` is a commit with at most one parent and no
 * recorded files: a rebase merge records only its tip.
 */
export function mergeFiles(root, { commit, files = [] }) {
  const shallow = isShallowEdge(root, commit);
  const changed = shallow ? null : changedBy(root, commit);
  return {
    files: [...new Set([...(changed ?? []), ...files])].sort(),
    missing: changed === null,
    shallow,
    oneCommit: changed !== null && files.length === 0 && parentsOf(root, commit) <= 1,
  };
}

/** Why the files of the commit are not known, what is left to say when none were recorded, and what to run: `{ why, unknown, fix }`. */
export const lackOf = ({ shallow }) => (shallow
  ? { why: 'is where this shallow clone starts, so it cannot tell what the commit changed', unknown: '', fix: 'git fetch --unshallow' }
  : { why: 'is not in this clone', unknown: ', so what it changed is not known', fix: 'git fetch' });
