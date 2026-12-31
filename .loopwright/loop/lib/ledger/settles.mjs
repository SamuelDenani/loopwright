/** What a ruling may settle: a criterion of its task, or a file that the merge of its task changed. */
import { mergeFiles } from './merge-files.mjs';

/** The problems of `settles` in a ruling about `task`, for the state as it is. */
export function settlesProblems(state, { task, settles = [], by }, root) {
  if (settles.length === 0) return [];
  if (by !== 'author') return ['settles is for the author: only a ruling by the author settles an item'];
  if (task === undefined) return ['settles needs "task": it settles what belongs to one task'];
  const found = state.tasks[task];
  if (!found?.registered) return [];
  const rest = settles.filter((one) => !found.criteria.some(({ id }) => id === one));
  if (rest.length === 0) return [];
  const { files, missing } = found.merged ? mergeFiles(root, found.merged) : { files: [], missing: false };
  const why = !found.merged ? `task #${task} is not merged` : (missing ? 'its merge commit is not in this clone, and no files were recorded' : `the merge of #${task} did not change it`);
  return rest.filter((one) => !files.includes(one)).map((one) => `settles "${one}" is not a criterion of task #${task}, and ${why}`);
}
