/** What `loop status` says: a view of the state, as data, and the same in words. */

/** `{ rfc, base, ledger, tasks, waitingOnPerson, rulings, forces, torn }`. */
export function viewOf({ state, torn }, { rfc, file }) {
  const tasks = Object.values(state.tasks).map(({ id, title, status, waitsOn, open, asks, rounds, merged, closed }) => ({ id, title, status, waitsOn, open, asks, rounds, merged, closed }));
  return {
    rfc, base: state.base, ledger: file, tasks,
    waitingOnPerson: tasks.flatMap((task) => task.asks.filter(({ outcome }) => outcome !== 'blocked').map((ask) => ({ task: task.id, ...ask }))),
    rulings: state.rulings, forces: state.forces, torn,
  };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const ids = (list) => list.map((id) => `#${id}`).join(', ');

const ending = ({ status, waitsOn, merged, closed }) => {
  if (status === 'waiting' && waitsOn.length > 0) return ` on ${ids(waitsOn)}`;
  if (merged) return ` (PR ${merged.pr})`;
  return closed ? ` (${closed.why})` : '';
};

function taskLines(task) {
  return [
    `#${task.id} ${task.title ?? '(no tasks line has it)'}: ${task.status}${ending(task)}`,
    ...task.open.map(({ label, since, dispatch }) => `  ${label} since ${since} (${dispatch})`),
    ...task.asks.filter(({ outcome }) => outcome === 'blocked').map(({ dispatch, text }) => `  ${dispatch} is blocked, it waits for: ${text}`),
    ...(task.rounds.length > 0 ? [`  ${plural(task.rounds.length, 'round')}`] : []),
  ];
}

const section = (title, lines) => (lines.length > 0 ? ['', `${title}:`, ...lines.map((one) => `  ${one}`)] : []);
const aboutRuling = ({ task, dispatch }) => (task === undefined ? (dispatch === undefined ? '' : `${dispatch} `) : `#${task} `);

export function render(view) {
  const base = view.base === null ? '' : ` · base ${view.base}`;
  return [
    `RFC ${view.rfc} · ${plural(view.tasks.length, 'task')}${base}`,
    ...view.tasks.flatMap(taskLines),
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

export const summaryOf = (view) => `RFC ${view.rfc}: ${plural(view.tasks.length, 'task')} (${Object.entries(counts(view)).map(([status, n]) => `${n} ${status}`).join(', ')})`;
