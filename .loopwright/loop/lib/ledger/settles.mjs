/** What a ruling may settle: a criterion of its task, a file that the merge of its task changed, or the persona gaps of an area that its reviews named. */
import { lackOf, mergeFiles } from './merge-files.mjs';
import { gapsOf } from './persona-gaps.mjs';
import { shown } from './ids.mjs';

/** `persona:<area>` settles the persona gaps of that area that the reviews of the task named. */
export const PERSONA = 'persona:';

/** The problems of `settles` in a ruling about `task`, for the state as it is. */
export function settlesProblems(state, { task, settles = [], by }, root) {
  if (settles.length === 0) return [];
  if (by !== 'author') return ['settles is for the author: only a ruling by the author settles an item'];
  if (task === undefined) return ['settles needs "task": it settles what belongs to one task'];
  const personas = settles.filter((one) => one.startsWith(PERSONA));
  const named = gapsOf(state).filter((gap) => gap.task === task).map(({ area }) => `${PERSONA}${area}`);
  const noGap = personas.filter((one) => !named.includes(one)).map((one) => `settles "${one}": no review of task ${shown(task)} named a gap in the persona of ${one.slice(PERSONA.length)}`);
  const found = state.tasks[task];
  if (!found?.registered) return noGap;
  const rest = settles.filter((one) => !one.startsWith(PERSONA) && !found.criteria.some(({ id }) => id === one));
  if (rest.length === 0) return noGap;
  const read = found.merged ? mergeFiles(root, found.merged) : { files: [], missing: false };
  const { files, missing } = read;
  const why = !found.merged ? `task ${shown(task)} is not merged` : (missing ? `its merge commit ${lackOf(read).why}, and no files were recorded` : `the merge of ${shown(task)} did not change it`);
  return [...noGap, ...rest.filter((one) => !files.includes(one)).map((one) => `settles "${one}" is not a criterion of task ${shown(task)}, and ${why}`)];
}
