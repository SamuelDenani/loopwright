/** What `loop next` says: the view as data, and the same in words. */
import { shown } from './ids.mjs';

/** `{ rfc, limit, finished, running, start, wait, torn }`, from what the law said. */
export function viewOf({ rfc, limit, finished, running, law, torn }) {
  const brief = ({ id, title, paths }) => ({ id, title, paths });
  return {
    rfc, limit, finished,
    running: running.map(({ rfc: of, ...task }) => ({ rfc: of, ...brief(task) })),
    start: law.start.map((task) => ({ ...brief(task), forced: task.forced })),
    wait: law.wait.map((task) => ({ ...brief(task), reasons: task.reasons })),
    torn,
  };
}

const where = (paths) => (paths.length === 0 ? 'no paths, so everything' : paths.join(', '));

/** A task of another RFC says which one: the ids of tasks are the repo's, and the RFC is where it is tracked. */
const nameOf = (own) => ({ rfc, id }) => (rfc === own ? shown(id) : `RFC ${rfc} ${shown(id)}`);

const REASON = {
  blocked: ({ by }) => `waits for ${by.map(shown).join(', ')}`,
  closed: ({ by }) => by.map((id) => `${shown(id)} was closed without a merge`).join(', '),
  overlap: ({ ours, theirs, with: other }, name) => `its ${ours} meets ${theirs} of ${name(other)}`,
  limit: ({ limit, held }, name) => `the limit is ${limit} and ${held.map(name).join(', ')} fill${held.length === 1 ? 's' : ''} it`,
  ops: () => 'ops: it never starts',
};

const forcedText = ({ over, said }) => `, forced over ${shown(over)}: "${said}"`;
const startLine = ({ id, title, paths, forced }) => `  ${shown(id)} ${title}: ${where(paths)}${forced.map(forcedText).join('')}`;

export function render(view) {
  const name = nameOf(view.rfc);
  const running = view.running.map((task) => `  ${name(task)} ${task.title}: ${where(task.paths)}`);
  const start = view.start.length === 0 ? ['', 'Nothing may start now.'] : ['', 'Start now:', ...view.start.map(startLine)];
  const wait = view.wait.flatMap((task) => [`  ${shown(task.id)} ${task.title}: ${where(task.paths)}`, ...task.reasons.map((reason) => `    ${REASON[reason.kind](reason, name)}`)]);
  return [
    `RFC ${view.rfc} · limit ${view.limit} · ${view.running.length} running`,
    ...(running.length > 0 ? ['', 'Running:', ...running] : []),
    ...start,
    ...(wait.length > 0 ? ['', 'Waits:', ...wait] : []),
  ].join('\n');
}
