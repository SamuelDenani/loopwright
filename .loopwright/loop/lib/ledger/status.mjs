/** What `loop status` says: a view of the state, as data, and the same in words. */
import { oneLine } from '../fields.mjs';
import { approvalOf } from './approval.mjs';
import { findingsOf } from './cause.mjs';
import { roundsText } from './rounds.mjs';
import { safe } from '../../../tracker/lib/safe.mjs';
import { shown } from './ids.mjs';

const WHAT = { branch: 'branch review', fix: 'fix', planner: 'the plan' };

/** Where a task with nothing open stopped: its last round with its step and verdict, or a plan and no code yet. Null for the others. */
function stoppedOf({ status, rounds }) {
  const last = status === 'working' ? rounds.filter(({ replacedBy }) => !replacedBy).at(-1) : undefined;
  if (last === undefined) return null;
  const noCode = last.role === 'planner' && !rounds.some(({ role }) => role === 'coder');
  return `${last.dispatch} ${last.role}, ${WHAT[last.key] ?? last.key.replace(':', ' ')}: ${last.outcome ?? 'ended without an answer'}${last.verdict ? `, verdict ${last.verdict}` : ''}${noCode ? ', no code yet' : ''}`;
}

/** `{ rfc, base, ledger, tasks, waitingOnPerson, rulings, forces, torn }`. */
export function viewOf({ state, torn }, { rfc, file }) {
  const tasks = Object.values(state.tasks).map((task) => {
    const { id, title, status, waitsOn, closedBlockers, open, asks, rounds, review, merged, closed } = task;
    return { id, title, status, waitsOn, closedBlockers, open, asks, rounds, review, merged, closed, approval: task.registered ? approvalOf(task) : null, stopped: stoppedOf(task), findings: findingsOf(state, task) };
  });
  return {
    rfc, base: state.base, ledger: file, tasks,
    waitingOnPerson: tasks.flatMap((task) => task.asks.filter(({ outcome }) => outcome !== 'blocked').map((ask) => ({ task: task.id, ...ask }))),
    rulings: state.rulings, forces: state.forces, torn,
  };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** A text of several lines stays inside its item: the lines after the first are indented. */
const inside = (text, pad) => text.split('\n').join(`\n${pad}`);

/** How long before `now`, in the one unit that says it; a time that is yet to come is just now. */
export function ago(since, now) {
  const minutes = Math.floor((now - new Date(since)) / 60_000);
  if (!(minutes >= 1)) return 'under a minute ago';
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} d ago`;
}

const ending = ({ status, waitsOn, closedBlockers, merged, closed }) => {
  if (status === 'waiting' && waitsOn.length > 0) return ` on ${waitsOn.map((id) => `${shown(id)}${closedBlockers.includes(id) ? ' (closed, not merged)' : ''}`).join(', ')}`;
  if (merged) return ` (PR ${merged.pr})`;
  return closed ? ` (${closed.why})` : '';
};

function reviewLines({ approved, toReview, changes }) {
  return [
    ...(approved.length > 0 ? [`  approved: ${approved.join(', ')}`] : []),
    ...(toReview.length > 0 ? [`  still to review: ${toReview.join(', ')}`] : []),
    ...changes.flatMap(({ dispatch, of, findings }) => [`  changes asked by ${dispatch} (${of}):`, ...findings.map((finding) => `    - ${inside(finding, '      ')}`)]),
  ];
}

/** One finding: the line to copy into a brief, then each dispatch sent for it with its cause. */
const findingLine = ({ line, dispatches }) => `  finding "${line}": ${dispatches.map(({ dispatch, outcome, cause }) => (
  `${dispatch} ${outcome ?? 'open'}, ${cause ? `cause "${oneLine(`${cause.at}: ${cause.what}`)}"` : 'no cause'}`
)).join('; ')}`;

/** A task that is open and has no approval of its current text waits for one: nothing is dispatched on it. */
function approvalLine({ approval, merged, closed }) {
  if (!approval || approval.status === 'ok' || merged || closed) return [];
  return [`  waits for an approval: ${approval.status === 'none' ? 'none is recorded' : `its text changed after ${approval.who} approved it (${approval.at})`}`];
}

// What a worker line carries was written by agentop or by a hand: one line, cut.
const seen = (text) => safe(text ?? '', 120);

const WORKER_SAYS = {
  opening: () => 'starting as a session, not confirmed yet',
  opened: ({ session }) => `opened as session ${seen(session)}`,
  asked: ({ session }) => `session ${seen(session)} was asked once for its answer`,
  waiting: ({ why }) => `waits for room: ${seen(why)}`,
  failed: ({ why }) => `could not start as a session: ${seen(why)}`,
};
const workerLine = ({ worker }) => (worker ? [`    ${WORKER_SAYS[worker.state](worker)}`] : []);

function taskLines(task, now) {
  return [
    `${shown(task.id)} ${task.title ?? '(no tasks line has it)'}: ${task.status}${ending(task)}`,
    ...approvalLine(task),
    ...task.open.flatMap((one) => [`  ${one.dispatch} ${one.label}: ${one.work}, ${one.model}, since ${one.since} (${ago(one.since, now)})`, `    prompt: ${one.prompt}`, ...workerLine(one)]),
    ...(task.stopped ? [`  stopped after ${task.stopped}`] : []),
    ...task.findings.map(findingLine),
    ...reviewLines(task.review),
    ...task.asks.filter(({ outcome }) => outcome === 'blocked').map(({ dispatch, text }) => `  ${dispatch} is blocked, it waits for: ${inside(text, '    ')}`),
    ...task.rounds.filter(({ ended }) => ended).map(({ dispatch }) => `  ${dispatch} ended without an answer`),
    ...task.rounds.filter(({ replacedBy }) => replacedBy).map(({ dispatch, replacedBy }) => `  ${dispatch} was replaced by ${replacedBy}`),
    ...(task.rounds.length > 0 ? [`  ${roundsText(task.rounds)}`] : []),
  ];
}

const section = (title, items) => (items.length > 0 ? ['', `${title}:`, ...items.map((item) => `  ${inside(item, '    ')}`)] : []);
const aboutRuling = ({ task, dispatch }) => (task === undefined ? (dispatch === undefined ? '' : `${dispatch} `) : `${shown(task)} `);

export function render(view, now) {
  const base = view.base === null ? '' : ` · base ${view.base}`;
  return [
    `RFC ${view.rfc} · ${plural(view.tasks.length, 'task')}${base}`,
    ...view.tasks.flatMap((task) => taskLines(task, now)),
    ...section('Waits on the person', view.waitingOnPerson.map(({ task, dispatch, outcome, text }) => `${shown(task)} ${dispatch} ${outcome}: ${text}`)),
    ...section('Rulings', view.rulings.map((one) => `${aboutRuling(one)}${one.question} ${one.decision} (${one.by}; if wrong: ${one.costIfWrong})`)),
    ...section('Forced', view.forces.map(({ task, over, said }) => `${shown(task)} over ${shown(over)}: ${said}`)),
    ...(view.torn.length > 0 ? ['', `Torn lines: ${view.torn.map(({ line }) => line).join(', ')}`] : []),
  ].join('\n');
}

/** `{ running: 1, waiting: 2 }`, in the order that the tasks show them. */
export function counts(view) {
  const found = {};
  for (const { status } of view.tasks) found[status] = (found[status] ?? 0) + 1;
  return found;
}

export const summaryOf = (view) => {
  const torn = view.torn.length > 0 ? `; torn lines: ${view.torn.map(({ line }) => line).join(', ')}` : '';
  return `RFC ${view.rfc}: ${plural(view.tasks.length, 'task')} (${Object.entries(counts(view)).map(([status, n]) => `${n} ${status}`).join(', ')})${torn}`;
};
