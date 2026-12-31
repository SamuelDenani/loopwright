/** The state of an RFC's ledger, and what its merges did: items, in the form of lib/audit/map.mjs. */
import { matcher } from '../globs.mjs';
import { changedBy } from '../ledger/diff.mjs';
import { givenBy } from '../ledger/criteria.mjs';
import { pathsOf, sharedOf } from '../ledger/repo.mjs';
import { isSpecOf } from '../ledger/spec.mjs';

const item = (kind, task, rfc, what, fix) => ({ label: 'RFC', kind, area: `#${task}`, what, fix: fix ?? `a person settles it with loop ledger ruling --rfc ${rfc}` });

const unfinished = ({ id, title, status, waitsOn }, rfc) => item('open-task', id, rfc, `"${title ?? '(no tasks line has it)'}" is ${status}${waitsOn.length > 0 ? ` on ${waitsOn.map((one) => `#${one}`).join(', ')}` : ''}`, `loop status --rfc ${rfc}`);

const outOfDispatch = (task, rfc) => task.open.map((one) => item('open-dispatch', task.id, rfc, `${one.dispatch} (${one.label}) is still out: ${one.work}, since ${one.since}`, `loop ledger return --rfc ${rfc} --dispatch ${one.dispatch}`));

const unruled = (task, rfc) => task.asks.map(({ dispatch, outcome, text }) => item('unruled', task.id, rfc, outcome === 'blocked' ? `${dispatch} is blocked, it waits for: ${text}` : `${dispatch} came back ${outcome}: ${text}`));

/** A merged task needs each criterion met in the last branch review of an area that it touched. */
function unmet(task, state, rfc) {
  const met = Object.values(task.branch).flatMap(({ dispatch }) => givenBy(state.dispatches[dispatch]).filter((one) => one.met).map(({ id }) => id));
  return task.criteria.filter(({ id }) => !met.includes(id)).map(({ id }) => item('unmet', task.id, rfc, `criterion ${id} was met by no branch review`));
}

/** What the merge commit changed that the task did not declare: not its own spec, not the shared files. */
function outside(task, state, rfc, root) {
  const { commit } = task.merged;
  const changed = changedBy(root, commit);
  if (changed === null) return [item('unknown', task.id, rfc, `its merge commit ${commit} is not in this clone, so what it changed is not known`, 'git fetch, then audit again')];
  const declared = pathsOf(task, state);
  const own = matcher(declared);
  const shared = matcher(sharedOf(root));
  return changed.filter((file) => !own(file) && !shared(file) && !isSpecOf(task.id, file))
    .map((file) => item('outside', task.id, rfc, `its merge commit ${commit.slice(0, 7)} changed ${file}, outside its paths (${declared.join(', ')})`));
}

/** `{ items }` for the state of one RFC. */
export function rfcItems({ state, torn }, rfc, root) {
  const tasks = Object.values(state.tasks);
  const ended = ({ merged, closed }) => Boolean(merged || closed);
  const merged = tasks.filter((task) => task.merged);
  return [
    ...tasks.filter((task) => !ended(task)).map((task) => unfinished(task, rfc)),
    ...tasks.flatMap((task) => outOfDispatch(task, rfc)),
    ...tasks.flatMap((task) => unruled(task, rfc)),
    ...merged.flatMap((task) => unmet(task, state, rfc)),
    ...merged.flatMap((task) => outside(task, state, rfc, root)),
    ...torn.map(({ line }) => ({ note: true, label: 'RFC', kind: 'torn', area: `ledger`, what: `line ${line} of the ledger is torn and was skipped` })),
  ];
}
