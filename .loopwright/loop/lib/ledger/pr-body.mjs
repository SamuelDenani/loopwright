/** The text of a PR for a task, from its ledger alone: what is missing is written as missing, and nothing is refused. */
import { oneLine } from '../fields.mjs';
import { givenBy } from './criteria.mjs';
import { dispatchOf } from './keys.mjs';
import { approvalPart } from './pr-approval.mjs';
import { notCheckedOf } from './not-checked.mjs';
import { fixRoundsOf } from './rounds.mjs';

export const START = '<!-- loop pr-body -->';
export const END = '<!-- /loop pr-body -->';
// shortcut: a cell is cut at this many characters, since GitHub limits a body; the whole answer is in the ledger.
const CELL = 500;
const MISSING = ['missing', 'missing', 'no branch review answers it'];

/** A comment opener or closer is broken up, so that an agent cannot write one of the markers, or a comment that is not shown. */
export const quiet = (text) => text.replaceAll('<!--', '<!\u200b--').replaceAll('-->', '--\u200b>');

/** The way every text is written for a PR that may be public: on one line, and with the home folder as `~`. */
function writer(home) {
  const own = home.length > 1 ? new RegExp(`${home.replace(/\/+$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-]|\\.\\w)`, 'g') : null;
  const flat = (text) => quiet(oneLine(own ? text.replace(own, '~') : text));
  const cut = (text) => (Array.from(text).length > CELL ? `${Array.from(text).slice(0, CELL - 1).join('')}…` : text);
  // A backslash before a pipe is doubled, or the escape of the pipe would eat it.
  const cell = (text) => cut(flat(text)).replace(/(\\*)\|/g, '$1$1\\|');
  // A text that somebody else wrote is one JSON string, cut as a cell is: it cannot spell a phrase of the line around it.
  const quoted = (text) => JSON.stringify(cut(flat(text)));
  return { flat, cell, quoted };
}

/** The rows of one criterion: one for each last branch review that answered it. */
function rowsOf(criterion, reviews, cell) {
  const text = `**${criterion.id}** ${criterion.action} → ${criterion.effect}`;
  const rows = reviews.flatMap((made) => givenBy(made).filter(({ id }) => id === criterion.id).map((one) => [
    one.ran, one.met ? one.showed : `NOT MET: ${one.showed}`, `${made.persona?.name ?? 'someone'}, branch review of ${made.area} (${made.id})`,
  ]));
  return (rows.length > 0 ? rows : [MISSING]).map((row) => `| ${[text, ...row].map(cell).join(' | ')} |`);
}

function criteriaPart(task, reviews, cell) {
  return ['## Criteria', '', '| Criterion | What I ran | What I saw | By |', '|---|---|---|---|', ...task.criteria.flatMap((one) => rowsOf(one, reviews, cell))];
}

function rulingsPart(state, task, flat) {
  const own = state.rulings.filter((one) => one.task === task.id || dispatchOf(state, one.dispatch)?.task === task.id);
  const line = (one) => `- **${flat(one.question)}** ${flat(one.decision)} Decided by the ${one.by}. If wrong: ${flat(one.costIfWrong)}`;
  return ['## Rulings', '', ...(own.length > 0 ? own.map(line) : ['None.'])];
}

/** What was not checked: once the task is ready (every area that the diff touches has its branch review of this head) the reviews were told what the coders and the step reviews left, so they say what remains; until then, everyone's. */
function notCheckedPart(dispatches, reviews, ready, flat) {
  const said = notCheckedOf(ready ? reviews : dispatches);
  return ['## Not checked', '', ...(said.length > 0 ? said.map(({ text, one }) => `- ${flat(`${text} (${one.persona?.name ?? 'someone'}, ${one.role}, ${one.id})`)}`) : ['Nothing was recorded.'])];
}

/**
 * The PR body of task `task.id`, between two comments that say where it begins and ends, so that
 * a later one takes its place and nothing else of the body. `state` is the state of its ledger,
 * `notes` the lines to say of it in comments, `ready` whether `loop ready` says yes now, `home` the folder that is written as `~`.
 */
export function prBody(state, task, { home = '', notes = [], ready = false } = {}) {
  const { flat, cell, quoted } = writer(home);
  const dispatches = task.dispatches.map((id) => state.dispatches[id]);
  const reviews = Object.values(task.branch).map(({ dispatch }) => state.dispatches[dispatch]);
  return [
    START, ...approvalPart(state, task, quoted), '', ...criteriaPart(task, reviews, cell), '', ...rulingsPart(state, task, flat), '', ...notCheckedPart(dispatches, reviews, ready, flat), '',
    `Dispatches: ${task.rounds.length}, fix rounds: ${fixRoundsOf(task.rounds)}`, ...notes.map((note) => `<!-- ${note} -->`), END,
  ].join('\n');
}
