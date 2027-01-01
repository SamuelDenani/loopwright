/** What a state says of each task, worked out from what happened to it. */
import { isOpen, keyOf, labelOf, outcomeOf, workOf } from './keys.mjs';

const ASKS = ['needs-clarification', 'outside-scope', 'blocked'];

const askText = ({ outcome, question, what, belongsTo, waitsFor }) => {
  if (outcome === 'needs-clarification') return question;
  return outcome === 'blocked' ? waitsFor : `${what}${belongsTo ? ` (it belongs to ${belongsTo})` : ''}`;
};

/** A blocker holds until it merged. One that was closed without a merge holds until the person said otherwise, with words, for this pair, after it closed. */
const holds = (state, task) => (id) => !state.tasks[id]?.merged
  && !(state.tasks[id]?.closed && state.forces.some((one, at) => one.task === task.id && one.over === id && one.said.trim() !== '' && state.forceAt[at] > state.closedAt[id]));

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
  replacedBy: dispatch.replacedBy, ...(dispatch.ended ? { ended: true } : {}),
});

// `worker` is there only for a dispatch that `loop worker` touched, so that an old ledger reads as it did.
const openOf = (dispatch, worker) => ({
  dispatch: dispatch.id, role: dispatch.role, name: dispatch.persona?.name ?? null, area: dispatch.area, since: dispatch.at, label: labelOf(dispatch),
  work: workOf(dispatch), model: dispatch.model, prompt: dispatch.prompt, ...(worker ? { worker } : {}),
});

/** The areas that the code of the task touched: where a review is needed. */
const touchedBy = (dispatches) => [...new Set(dispatches.filter((one) => one.role === 'coder' && outcomeOf(one) === 'done').flatMap(({ area, others }) => [area, ...(others ?? [])]))];

/** Which areas are approved, which are still to review, and what changes the reviews asked for. */
function reviewOf(task, touched) {
  const changes = [
    ...Object.entries(task.branch).map(([area, one]) => [`branch review of ${area}`, one]),
    ...Object.entries(task.steps).map(([key, one]) => [key.replace(':', ' '), one]),
  ].filter(([, one]) => one.verdict === 'changes').map(([of, one]) => ({ dispatch: one.dispatch, of, findings: one.findings }));
  return {
    approved: touched.filter((area) => task.branch[area]?.verdict === 'approved'),
    toReview: touched.filter((area) => task.branch[area] === undefined),
    changes,
  };
}

function statusOf(task, open, asks) {
  if (task.merged) return 'merged';
  if (task.closed) return 'closed';
  if (open.length > 0) return 'running';
  if (asks.some(({ outcome }) => outcome !== 'blocked')) return 'needs-answer';
  if (asks.length > 0) return 'blocked';
  if (task.review.toReview.length === 0 && task.review.changes.length === 0 && task.review.approved.length > 0) return 'approved';
  return task.dispatches.length > 0 ? 'working' : 'waiting';
}

/** Adds to each task `status`, `open` (the dispatches that have not come back and were not replaced), `asks`, `waitsOn` (`closedBlockers` of them closed without a merge), `rounds` and `review`; and `next`, the id of the next dispatch. */
export function settle(state) {
  for (const task of Object.values(state.tasks)) {
    const dispatches = task.dispatches.map((id) => state.dispatches[id]);
    task.open = dispatches.filter(isOpen).map((one) => openOf(one, state.workers[one.id]));
    task.asks = asksOf(dispatches, state.rulings, state.dispatches);
    task.waitsOn = task.blockedBy.filter(holds(state, task));
    task.closedBlockers = task.waitsOn.filter((id) => state.tasks[id]?.closed);
    task.rounds = dispatches.map((dispatch) => roundOf(dispatch, state.dispatches));
    task.review = reviewOf(task, touchedBy(dispatches));
    task.status = statusOf(task, task.open, task.asks);
  }
  state.next = `d${Math.max(0, ...state.order.map((id) => Number(id.slice(1)))) + 1}`;
  return state;
}
