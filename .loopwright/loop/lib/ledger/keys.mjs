/** What a dispatch is about, as one string: the same work has the same key, whoever is asked to do it. */

/** A dispatch by its id: only one that the state has, and never a name that Object has. */
export const dispatchOf = (state, id) => (typeof id === 'string' && Object.hasOwn(state.dispatches, id) ? state.dispatches[id] : undefined);

const stepsOf = (dispatch, byId) => (dispatch.step ? [dispatch.step.n] : (dispatch.reviews ?? []).map((id) => (Object.hasOwn(byId, id) ? byId[id].step?.n : undefined)).filter((n) => n !== undefined));

/** `step:2`, `branch`, `fix`, or the role. A review of a step has the key of the step that it reviews. */
export function keyOf(dispatch, byId) {
  if (dispatch.step) return `step:${dispatch.step.n}`;
  if (dispatch.role === 'reviewer') {
    if (dispatch.scope === 'branch') return 'branch';
    const steps = [...new Set(stepsOf(dispatch, byId))].sort((a, b) => a - b);
    return steps.length > 0 ? `step:${steps.join('+')}` : 'step';
  }
  return dispatch.role === 'coder' ? 'fix' : dispatch.role;
}

/** The same task, role, area and work: what a second dispatch must not repeat while the first is out. */
export const sameWork = (a, b, byId) => a.task === b.task && a.role === b.role && a.area === b.area && a.fix === b.fix && keyOf(a, byId) === keyOf(b, byId);

export const outcomeOf = (dispatch) => dispatch.returned?.answer.outcome ?? null;

/** Why a dispatch did not come back done, or null when it did. */
export function notDone(dispatch) {
  const outcome = outcomeOf(dispatch);
  if (outcome === 'done') return null;
  if (dispatch.replacedBy) return `it was replaced by ${dispatch.replacedBy}`;
  if (dispatch.ended) return 'it ended without an answer';
  return outcome === null ? 'it is still open' : `it came back ${outcome}`;
}

/** Out, and nobody has taken its place. */
export const isOpen = (dispatch) => dispatch.returned === null && !dispatch.replacedBy && !dispatch.ended;

/** The states of a worker whose session is there: started, and not ended or closed. */
export const LIVE = ['opening', 'opened', 'asked'];

/** The dispatches of the same work as `event` that ended without an answer, the last ones: a dispatch of it that is out or came back ends the run. */
export function endedRun(state, event) {
  const same = (state.tasks[event.task]?.dispatches ?? []).map((id) => state.dispatches[id]).filter((one) => !one.replacedBy && sameWork(one, event, state.dispatches));
  return same.slice(same.findLastIndex((one) => !one.ended) + 1);
}

/** The dispatch of the same work that is still open, if there is one. */
export function twinOf(state, event) {
  return (state.tasks[event.task]?.dispatches ?? []).map((id) => state.dispatches[id]).find((one) => isOpen(one) && sameWork(one, event, state.dispatches));
}

/** `coder Vera · checkout`: who is on the work, for a person to read. */
export const labelOf = ({ role, persona, area }) => `${[role, persona?.name].filter(Boolean).join(' ')} · ${area}`;

const PLAIN = { coder: 'a fix', planner: 'the plan', investigator: 'the investigation' };

/** What the dispatch is for, in words. */
export function workOf(dispatch) {
  if (dispatch.step) return `step ${dispatch.step.n} of ${dispatch.step.of}`;
  return dispatch.role === 'reviewer' ? `${dispatch.scope} review` : PLAIN[dispatch.role];
}
