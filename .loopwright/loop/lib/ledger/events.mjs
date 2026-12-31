/** The body of each event that has one, as `loop ledger <event> --input` takes it. A field that is not here is refused by name. */
import { count, line, lines, listOf, objectOf, oneOf } from '../fields.mjs';
import { sha } from './approval.mjs';
import { CRITERION, pathOf } from '../brief.mjs';
import { isObject } from '../shape.mjs';
import { taskField } from './ids.mjs';

const commit = (value, where) => (typeof value === 'string' && /^[0-9a-f]{7,40}$/i.test(value) ? { errors: [], value } : { errors: [`${where} must be a commit: 7 to 40 hex digits`] });

const TASK = objectOf(
  { id: taskField, title: line, paths: listOf(pathOf), blockedBy: listOf(taskField), criteria: listOf(CRITERION, 1), labels: listOf(line), text: lines },
  ['blockedBy', 'labels', 'text'],
);

/** A file of the PR as `gh` names it: from the root of the repo, whole, and written as it is. */
function repoFile(value, where) {
  const checked = pathOf(value, where);
  if (checked.errors.length > 0) return checked;
  if (value.split('/').includes('..')) return { errors: [`${where}: ${value}: write the path without ..`] };
  return checked.value.endsWith('**') ? { errors: [`${where}: ${value}: a file, not a folder or a pattern`] } : checked;
}

const dispatchId = (value, where) => (typeof value === 'string' && /^d\d+$/.test(value) ? { errors: [], value } : { errors: [`${where} must be the id of a dispatch, as d3`] });
const APPROVAL = objectOf({ task: taskField, dispatch: dispatchId, by: oneOf('person', 'agent'), who: line, where: line }, ['task', 'dispatch']);

/** The approval of a task or the acceptance of a plan, never both: `by` has no default, and the hash is never in the body. */
function approval(value, where) {
  const found = APPROVAL(value, where);
  const one = isObject(value) && (value.task === undefined) !== (value.dispatch === undefined);
  return isObject(value) && !one ? { ...found, errors: [...found.errors, `${where} needs "task" or "dispatch", one of them`] } : found;
}

export const BODIES = {
  tasks: objectOf({ base: line, tasks: listOf(TASK, 1) }, ['base']),
  ruling: objectOf({ task: taskField, dispatch: line, question: lines, decision: lines, by: oneOf('author', 'coordinator'), costIfWrong: lines, settles: listOf(line) }, ['task', 'dispatch', 'settles']),
  force: objectOf({ task: taskField, over: taskField, said: lines }),
  merged: objectOf({ task: taskField, pr: count, commit, files: listOf(repoFile) }, ['files']),
  closed: objectOf({ task: taskField, why: lines }),
  approval,
};

/** A task as it is written: every field there, in one order, with the empty ones that the body left out. The text is kept as its hash, and only when it was sent. */
export const taskOf = ({ id, title, paths, blockedBy = [], criteria, labels = [], text }) => ({
  id, title, paths, blockedBy, criteria, labels, ...(text === undefined ? {} : { textHash: sha(text) }),
});
