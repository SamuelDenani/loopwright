/** The text of a PR for a task, from its ledger alone: what is missing is written as missing, and nothing is refused. */
import { givenBy } from './criteria.mjs';
import { dispatchOf } from './keys.mjs';

const flat = (text) => text.replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ').trim();
const cell = (text) => flat(text).replaceAll('|', '\\|');
const who = ({ persona, role }) => `${persona?.name ?? 'someone'}, ${role}`;

const MISSING = ['missing', 'missing', 'no branch review answers it'];

/** The rows of one criterion: one for each last branch review that answered it. */
function rowsOf(criterion, reviews) {
  const text = `**${criterion.id}** ${criterion.action} → ${criterion.effect}`;
  const rows = reviews.flatMap((made) => givenBy(made).filter(({ id }) => id === criterion.id).map((one) => [
    one.ran, one.met ? one.showed : `NOT MET: ${one.showed}`, `${made.persona?.name ?? 'someone'}, branch review of ${made.area} (${made.id})`,
  ]));
  return (rows.length > 0 ? rows : [MISSING]).map((row) => `| ${[text, ...row].map(cell).join(' | ')} |`);
}

function criteriaPart(task, reviews) {
  return ['## Criteria', '', '| Criterion | What I ran | What I saw | By |', '|---|---|---|---|', ...task.criteria.flatMap((one) => rowsOf(one, reviews))];
}

const rulingLine = (one) => `- **${flat(one.question)}** ${flat(one.decision)} Decided by the ${one.by}. If wrong: ${flat(one.costIfWrong)}`;

function rulingsPart(state, task) {
  const own = state.rulings.filter((one) => one.task === task.id || dispatchOf(state, one.dispatch)?.task === task.id);
  return ['## Rulings', '', ...(own.length > 0 ? own.map(rulingLine) : ['None.'])];
}

/** Each line that a coder or a reviewer said it did not check, once, with the first who said it. */
function notCheckedPart(task, dispatches) {
  const seen = new Set();
  const lines = dispatches.filter((one) => ['coder', 'reviewer'].includes(one.role) && one.returned?.answer.outcome === 'done').flatMap((one) => (
    one.returned.answer.notChecked.split(/\r?\n/).map((text) => text.trim().replace(/^[-*]\s+/, '')).filter(Boolean).map((text) => ({ text, one }))
  )).filter(({ text }) => !seen.has(text) && seen.add(text));
  return ['## Not checked', '', ...(lines.length > 0 ? lines.map(({ text, one }) => `- ${flat(text)} (${who(one)}, ${one.id})`) : ['Nothing was recorded.'])];
}

/** The PR body of task `task.id`; `state` is the state of its ledger. */
export function prBody(state, task) {
  const dispatches = task.dispatches.map((id) => state.dispatches[id]);
  const reviews = Object.values(task.branch).map(({ dispatch }) => state.dispatches[dispatch]);
  return [...criteriaPart(task, reviews), '', ...rulingsPart(state, task), '', ...notCheckedPart(task, dispatches), '', `Rounds: ${task.rounds.length}`].join('\n');
}
