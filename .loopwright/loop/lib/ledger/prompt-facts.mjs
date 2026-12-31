/** What the ledger knows of a piece of work and a dispatch of it must have: the blocks of lines that `loop ledger dispatch` adds to the prompt, quoted so that none starts a part of it. */
import { blocks, quote } from '../brief-prompt.mjs';
import { givenBy } from './criteria.mjs';
import { dispatchOf } from './keys.mjs';

/** The findings of a review that asked for changes, and the criteria it did not find met, as that review gave them. */
function changesOf(state, review, label) {
  if (review?.verdict !== 'changes') return [];
  const unmet = givenBy(dispatchOf(state, review.dispatch)).filter(({ met }) => met === false);
  return [blocks(
    review.findings.length > 0 ? quote(`${label} (${review.dispatch}) asked for changes. Its findings:`, review.findings.join('\n\n')) : [`${label} (${review.dispatch}) asked for changes.`],
    unmet.length > 0 ? quote('Criteria it did not find met:', unmet.map(({ id, ran, showed }) => `${id}: ran \`${ran}\` and saw ${showed}`).join('\n')) : [],
  )];
}

/** What each dispatch that is reviewed did: the text of its step, or of its fix. */
const doneBy = (state, ids) => ids.flatMap((id) => {
  const one = dispatchOf(state, id);
  if (one?.step) return [quote(`The step that ${id} did, step ${one.step.n} of ${one.step.of}:`, one.step.text)];
  return one?.fix ? [quote(`The fix that ${id} did:`, one.fix)] : [];
});

const rulingsOf = (state, task) => state.rulings.filter((one) => one.task === task.id || dispatchOf(state, one.dispatch)?.task === task.id);

/**
 * The blocks for the dispatch `event`, which is about to be recorded in `state`: the base branch, always, and by role
 * what the last reviews asked for (a coder), the work under review (a step reviewer), the rulings (a branch reviewer).
 */
export function factsOf(state, event) {
  const task = state.tasks[event.task];
  const byRole = {
    coder: () => (event.step
      ? changesOf(state, task.steps[`step:${event.step.n}`], `The last review of step ${event.step.n}`)
      : Object.entries(task.branch).flatMap(([area, review]) => changesOf(state, review, `The last branch review of ${area}`))),
    reviewer: () => {
      if (event.scope === 'step') return doneBy(state, event.reviews ?? []);
      const rulings = rulingsOf(state, task);
      return rulings.length === 0 ? [] : [quote('Rulings on this task, so that you can judge what was deferred:', rulings.map((one) => `${one.question} ${one.decision} Decided by the ${one.by}. If wrong: ${one.costIfWrong}`).join('\n\n'))];
    },
  };
  return [[`Base branch: ${state.base}`], ...(byRole[event.role]?.() ?? [])];
}
