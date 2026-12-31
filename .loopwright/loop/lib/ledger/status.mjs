/** What `loop status` says: a view of the state, as data, and the same in words. */

/** `{ rfc, base, ledger, tasks, waitingOnPerson, rulings, forces, torn }`. */
export function viewOf({ state, torn }, { rfc, file }) {
  const tasks = Object.values(state.tasks).map(({ id, title, status, waitsOn, open, asks, rounds, review, merged, closed }) => ({ id, title, status, waitsOn, open, asks, rounds, review, merged, closed }));
  return {
    rfc, base: state.base, ledger: file, tasks,
    waitingOnPerson: tasks.flatMap((task) => task.asks.filter(({ outcome }) => outcome !== 'blocked').map((ask) => ({ task: task.id, ...ask }))),
    rulings: state.rulings, forces: state.forces, torn,
  };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const ids = (list) => list.map((id) => `#${id}`).join(', ');
/** A text of several lines stays inside its item: the lines after the first are indented. */
const inside = (text, pad) => text.split('\n').join(`\n${pad}`);

/** How long before `now`, in the one unit that says it; a time that is yet to come is just now. */
export function ago(since, now) {
  const minutes = Math.floor((now - new Date(since)) / 60_000);
  if (!(minutes >= 1)) return 'under a minute ago';
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} d ago`;
}

const ending = ({ status, waitsOn, merged, closed }) => {
  if (status === 'waiting' && waitsOn.length > 0) return ` on ${ids(waitsOn)}`;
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

function taskLines(task, now) {
  return [
    `#${task.id} ${task.title ?? '(no tasks line has it)'}: ${task.status}${ending(task)}`,
    ...task.open.flatMap((one) => [`  ${one.dispatch} ${one.label}: ${one.work}, ${one.model}, since ${one.since} (${ago(one.since, now)})`, `    prompt: ${one.prompt}`]),
    ...reviewLines(task.review),
    ...task.asks.filter(({ outcome }) => outcome === 'blocked').map(({ dispatch, text }) => `  ${dispatch} is blocked, it waits for: ${inside(text, '    ')}`),
    ...task.rounds.filter(({ replacedBy }) => replacedBy).map(({ dispatch, replacedBy }) => `  ${dispatch} was replaced by ${replacedBy}`),
    ...(task.rounds.length > 0 ? [`  ${plural(task.rounds.length, 'round')}`] : []),
  ];
}

const section = (title, items) => (items.length > 0 ? ['', `${title}:`, ...items.map((item) => `  ${inside(item, '    ')}`)] : []);
const aboutRuling = ({ task, dispatch }) => (task === undefined ? (dispatch === undefined ? '' : `${dispatch} `) : `#${task} `);

export function render(view, now) {
  const base = view.base === null ? '' : ` · base ${view.base}`;
  return [
    `RFC ${view.rfc} · ${plural(view.tasks.length, 'task')}${base}`,
    ...view.tasks.flatMap((task) => taskLines(task, now)),
    ...section('Waits on the person', view.waitingOnPerson.map(({ task, dispatch, outcome, text }) => `#${task} ${dispatch} ${outcome}: ${text}`)),
    ...section('Rulings', view.rulings.map((one) => `${aboutRuling(one)}${one.question} ${one.decision} (${one.by}; if wrong: ${one.costIfWrong})`)),
    ...section('Forced', view.forces.map(({ task, over, said }) => `#${task} over #${over}: ${said}`)),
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
