/** The state of an RFC's ledger, and what its merges did: items, in the form of lib/audit/map.mjs. */
import { matcher } from '../globs.mjs';
import { readMap } from '../map.mjs';
import { givenBy } from '../ledger/criteria.mjs';
import { mergeFiles } from '../ledger/merge-files.mjs';
import { pathsOf, sharedOf } from '../ledger/repo.mjs';
import { isSpecOf } from '../ledger/spec.mjs';

const item = (kind, task, rfc, what, fix) => ({ label: 'RFC', kind, area: `#${task}`, what, fix: fix ?? `a person settles it with loop ledger ruling --rfc ${rfc}` });
const note = (kind, task, what) => ({ note: true, label: 'RFC', kind, area: `#${task}`, what });

/** The body of a ruling that would settle `settles` of `task`, for a person to fill in. */
const ruling = (rfc, task, question, settles) => `a person records it with loop ledger ruling --rfc ${rfc} --input - and the body ${JSON.stringify({
  task, question, decision: '<what the author decided>', by: 'author', costIfWrong: '<what it costs if this is wrong>', settles,
})}`;

/** What the author settled for a task, in a ruling that names it. */
const settledBy = (state, id) => new Set(state.rulings.filter(({ task, by }) => task === id && by === 'author').flatMap(({ settles = [] }) => settles));

const unfinished = ({ id, title, status, waitsOn }, rfc) => item('open-task', id, rfc, `"${title ?? '(no tasks line has it)'}" is ${status}${waitsOn.length > 0 ? ` on ${waitsOn.map((one) => `#${one}`).join(', ')}` : ''}`, `loop status --rfc ${rfc}`);

const outOfDispatch = (task, rfc) => task.open.map((one) => item('open-dispatch', task.id, rfc, `${one.dispatch} (${one.label}) is still out: ${one.work}, since ${one.since}`, `loop ledger return --rfc ${rfc} --dispatch ${one.dispatch}`));

const unruled = (task, rfc) => task.asks.map(({ dispatch, outcome, text }) => item('unruled', task.id, rfc, outcome === 'blocked' ? `${dispatch} is blocked, it waits for: ${text}` : `${dispatch} came back ${outcome}: ${text}`));

/** A merged task needs each criterion met in the last branch review of an area that it touched. */
function unmet(task, state, rfc) {
  const met = Object.values(task.branch).flatMap(({ dispatch }) => givenBy(state.dispatches[dispatch]).filter((one) => one.met).map(({ id }) => id));
  const settled = settledBy(state, task.id);
  return task.criteria.filter(({ id }) => !met.includes(id) && !settled.has(id))
    .map(({ id }) => item('unmet', task.id, rfc, `criterion ${id} was met by no branch review`, ruling(rfc, task.id, `Why was ${id} not met?`, [id])));
}

/** What the merge changed that the task did not declare: not its own spec, not the shared files, not what the author settled. */
function outside(task, state, rfc, root) {
  const { commit } = task.merged;
  const read = mergeFiles(root, task.merged);
  const recorded = task.merged.files?.length > 0;
  if (read.missing && !recorded) return [item('unknown', task.id, rfc, `its merge commit ${commit} is not in this clone, so what it changed is not known`, 'git fetch, then audit again')];
  const declared = pathsOf(task, state);
  const [own, shared, settled] = [matcher(declared), matcher(sharedOf(root)), settledBy(state, task.id)];
  return [
    ...(read.missing ? [note('merge', task.id, `its merge commit ${commit} is not in this clone; the audit read the files recorded with the merge`)] : []),
    ...(read.oneCommit ? [note('merge', task.id, `its merge commit ${commit.slice(0, 7)} has one parent and no "files" were recorded, so the audit read that one commit only; a rebase merge has more. Record the files of the PR with ledger merged, from: gh api repos/{owner}/{repo}/pulls/${task.merged.pr}/files --paginate (\`gh pr view --json files\` stops at 100 files)`)] : []),
    ...read.files.filter((file) => !own(file) && !shared(file) && !isSpecOf(task.id, file) && !settled.has(file))
      .map((file) => item('outside', task.id, rfc, `its merge commit ${commit.slice(0, 7)} changed ${file}, outside its paths (${declared.join(', ')})`, ruling(rfc, task.id, `Why did the merge change ${file}?`, [file]))),
  ];
}

/** What the reviews said that a persona does not say: each area and text once, from the reviews that came back done and were not replaced. */
function personaGaps(state, root) {
  const known = (readMap(root)?.areas ?? []).map(({ id }) => id);
  const seen = new Map();
  for (const one of Object.values(state.dispatches)) {
    const { answer } = one.returned ?? {};
    if (one.role !== 'reviewer' || answer?.outcome !== 'done') continue;
    for (const { area, what } of answer.personaGaps ?? []) if (!seen.has(`${area}\n${what}`)) seen.set(`${area}\n${what}`, { area, what: what.replace(/\.$/, ''), by: `${one.id} of #${one.task}` });
  }
  return [...seen.values()].map(({ area, what, by }) => (known.includes(area)
    ? { kind: 'persona-gap', area, what: `the persona does not say: ${what} (found by the review ${by})`, fix: `loop onboard refresh ${area}` }
    : { note: true, kind: 'persona-gap', area, what: `a review named a gap in the persona of an area that the map does not have (${what})` }));
}

/** `items` for the state of one RFC. */
export function rfcItems({ state, torn }, rfc, root) {
  const tasks = Object.values(state.tasks);
  const merged = tasks.filter((task) => task.merged);
  return [
    ...tasks.filter((task) => !task.merged && !task.closed).map((task) => unfinished(task, rfc)),
    ...tasks.flatMap((task) => outOfDispatch(task, rfc)),
    ...tasks.flatMap((task) => unruled(task, rfc)),
    ...merged.flatMap((task) => unmet(task, state, rfc)),
    ...merged.flatMap((task) => outside(task, state, rfc, root)),
    ...personaGaps(state, root),
    ...torn.map(({ line }) => ({ note: true, label: 'RFC', kind: 'ledger', area: 'ledger', what: `line ${line} of the ledger is torn and was skipped` })),
  ];
}

/** What a clean audit says of the RFC, naming a task that was closed as closed and not as merged. */
export function addsUp({ state }, rfc) {
  const tasks = Object.values(state.tasks);
  const closed = tasks.filter((task) => task.closed && !task.merged);
  const ended = closed.length > 0 ? `, ${closed.length} closed without a merge (${closed.map(({ id }) => `#${id}`).join(', ')})` : '';
  return `RFC ${rfc} adds up: ${tasks.filter((task) => task.merged).length} merged${ended}, nothing is open, every merged task met its criteria, and no merge touched a file outside its task.`;
}
