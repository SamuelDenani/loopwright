/** What a dispatch is about, as one string: the same work has the same key, whoever is asked to do it. */

const stepsOf = (dispatch, byId) => (dispatch.step ? [dispatch.step.n] : (dispatch.reviews ?? []).map((id) => byId[id]?.step?.n).filter((n) => n !== undefined));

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

/** `coder Vera · checkout`: who is on the work, for a person to read. */
export const labelOf = ({ role, persona, area }) => `${[role, persona?.name].filter(Boolean).join(' ')} · ${area}`;
