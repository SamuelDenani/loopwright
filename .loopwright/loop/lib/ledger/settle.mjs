/** What a state says of each task, worked out from what happened to it. */
import { keyOf, labelOf, outcomeOf } from './keys.mjs';

const ASKS = ['needs-clarification', 'outside-scope', 'blocked'];
const ENDED = (task) => task?.merged || task?.closed;

const askText = ({ outcome, question, what, belongsTo, waitsFor }) => {
  if (outcome === 'needs-clarification') return question;
  return outcome === 'blocked' ? waitsFor : `${what}${belongsTo ? ` (it belongs to ${belongsTo})` : ''}`;
};

/** A question or a block is over with a ruling that names its dispatch, or with a later dispatch for the same step. */
function asksOf(dispatches, rulings, byId) {
  return dispatches.flatMap((dispatch, at) => {
    const outcome = outcomeOf(dispatch);
    const key = keyOf(dispatch, byId);
    const over = rulings.some(({ dispatch: id }) => id === dispatch.id) || dispatches.slice(at + 1).some((later) => keyOf(later, byId) === key);
    return ASKS.includes(outcome) && !over ? [{ dispatch: dispatch.id, outcome, text: askText(dispatch.returned.answer) }] : [];
  });
}

const roundOf = (dispatch, byId) => ({
  dispatch: dispatch.id, role: dispatch.role, area: dispatch.area, name: dispatch.persona?.name ?? null, key: keyOf(dispatch, byId), model: dispatch.model, since: dispatch.at,
  outcome: outcomeOf(dispatch), verdict: dispatch.returned?.answer.verdict ?? null, findings: dispatch.returned?.answer.findings ?? [], returnedAt: dispatch.returned?.at ?? null,
});

const approved = ({ branch }) => Object.keys(branch).length > 0 && Object.values(branch).every((verdict) => verdict === 'approved');

function statusOf(task, open, asks) {
  if (task.merged) return 'merged';
  if (task.closed) return 'closed';
  if (open.length > 0) return 'running';
  if (asks.some(({ outcome }) => outcome !== 'blocked')) return 'needs-answer';
  if (asks.length > 0) return 'blocked';
  if (approved(task)) return 'approved';
  return task.dispatches.length > 0 ? 'working' : 'waiting';
}

/** Adds to each task `status`, `open` (the dispatches that have not come back), `asks`, `waitsOn` and `rounds`; and `next`, the id of the next dispatch. */
export function settle(state) {
  for (const task of Object.values(state.tasks)) {
    const dispatches = task.dispatches.map((id) => state.dispatches[id]);
    task.open = dispatches.filter(({ returned }) => returned === null).map((dispatch) => ({
      dispatch: dispatch.id, role: dispatch.role, name: dispatch.persona?.name ?? null, area: dispatch.area, since: dispatch.at,
      label: labelOf(dispatch),
    }));
    task.asks = asksOf(dispatches, state.rulings, state.dispatches);
    task.waitsOn = task.blockedBy.filter((id) => !ENDED(state.tasks[id]));
    task.rounds = dispatches.map((dispatch) => roundOf(dispatch, state.dispatches));
    task.status = statusOf(task, task.open, task.asks);
  }
  state.next = `d${Math.max(0, ...state.order.map((id) => Number(id.slice(1)))) + 1}`;
  return state;
}
