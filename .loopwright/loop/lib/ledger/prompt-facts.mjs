/** What the ledger knows of a piece of work and a dispatch of it must have: the blocks of lines that `loop ledger dispatch` adds to the prompt, quoted so that none starts a part of it. */
import { blocks, quote } from '../brief-prompt.mjs';
import { givenBy } from './criteria.mjs';
import { dispatchOf, endedRun, keyOf, outcomeOf } from './keys.mjs';
import { notCheckedOf } from './not-checked.mjs';

/** The reviews of the task that came back done, in order: only the last one of a piece of work counts, whatever coders came after it. */
const reviewsOf = (state, task) => task.dispatches.map((id) => state.dispatches[id]).filter((one) => one.role === 'reviewer' && outcomeOf(one) === 'done');

/** The steps that a review names: `step:1+2` is a review of steps 1 and 2. */
const stepsOf = (review, byId) => keyOf(review, byId).split(':')[1]?.split('+').map(Number) ?? [];

/** The last review that names the step, or the last branch review of the area; one that asked for changes is shown, and an approved one ends it. */
const lastChange = (reviews, named) => [reviews.filter(named).at(-1)].filter((one) => one?.returned.answer.verdict === 'changes');

/** The findings of a review that asked for changes, and the criteria it did not find met, as that review gave them. */
function changesOf(review, label) {
  const { findings = [] } = review.returned.answer;
  const unmet = givenBy(review).filter(({ met }) => met === false);
  return blocks(
    findings.length > 0 ? quote(`${label} (${review.id}) asked for changes. Its findings:`, findings.join('\n\n')) : [`${label} (${review.id}) asked for changes.`],
    unmet.length > 0 ? quote('Criteria it did not find met:', unmet.map(({ id, ran, showed }) => `${id}: ran \`${ran}\` and saw ${showed}`).join('\n')) : [],
  );
}

/** What each dispatch that is reviewed did: the text of its step, or of its fix. */
const doneBy = (state, ids) => ids.flatMap((id) => {
  const one = dispatchOf(state, id);
  if (one?.step) return [quote(`The step that ${id} did, step ${one.step.n} of ${one.step.of}:`, one.step.text)];
  return one?.fix ? [quote(`The fix that ${id} did:`, one.fix)] : [];
});

/** What an investigation that the fix names found: its cause, how it saw the failure, and what it ruled out. */
function investigationBlock(state, event) {
  const { id, returned: { answer } } = dispatchOf(state, event.investigation);
  const pairs = (items, left, right) => items.map((one) => `${one[left]}: ${one[right]}`).join('\n');
  return blocks(
    quote(`The investigation ${id} found this cause. Fix it; if it proves wrong, stop and say so:`, `${answer.cause.at}: ${answer.cause.what}`),
    quote('It reproduced the failure with:', pairs(answer.evidence, 'command', 'showed')),
    quote('It ruled out:', pairs(answer.ruledOut, 'alternative', 'check')),
  );
}

const rulingsOf = (state, task) => state.rulings.filter((one) => one.task === task.id || dispatchOf(state, one.dispatch)?.task === task.id);

/** What the coders and the step reviews of the task did not check: the branch review checks it, or says that it did not. */
function leftBlock(state, task) {
  const before = task.dispatches.map((id) => state.dispatches[id]).filter((one) => one.role === 'coder' || one.scope === 'step');
  const left = notCheckedOf(before).map(({ text, one }) => `${text} (${one.id})`);
  return left.length === 0 ? [] : [quote('The coders and the step reviews of this task did not check these. Check each one, or repeat it in your own Not checked:', left.join('\n'))];
}

/** The rulings of the task, so that a branch reviewer can judge what was deferred. */
function rulingsBlock(state, task) {
  const rulings = rulingsOf(state, task);
  return rulings.length === 0 ? [] : [quote('Rulings on this task, so that you can judge what was deferred:', rulings.map((one) => `${one.question} ${one.decision} Decided by the ${one.by}. If wrong: ${one.costIfWrong}`).join('\n\n'))];
}

/** What one ended worker left, in lines: its commits, and what it had not committed. A worktree that was gone when it ended left nothing to read. */
const leftOf = ({ head, ended }) => {
  if (ended.head === undefined) return ['Its worktree was gone when it ended, so what it had not committed is lost. Look at git log for what it did commit.'];
  return [ended.head === head ? 'It made no commit.' : `Its commits ${head}..${ended.head} are on the branch.`, ended.patch ? `What it had not committed is in ${ended.patch}.` : 'Nothing was left uncommitted.'];
};

/** Workers of this same work that ended without an answer: what they left on the branch, and what they had not committed. */
const endedBlocks = (state, event) => endedRun(state, event).map((one) => quote(`${one.id} ended without an answer. What it left is below: read both, and take only what holds.`, leftOf(one).join('\n')));

/**
 * The blocks for the dispatch `event`, which is about to be recorded in `state`: the base branch, always, and by role
 * what the last reviews asked for (a coder), the work under review (a step reviewer), the rulings (a branch reviewer).
 */
export function factsOf(state, event) {
  const task = state.tasks[event.task];
  const byRole = {
    coder: () => {
      const reviews = reviewsOf(state, task);
      const investigated = event.investigation === undefined ? [] : [investigationBlock(state, event)];
      const areas = [...new Set(reviews.filter((one) => one.scope === 'branch').map((one) => one.area))];
      const asked = event.step
        ? lastChange(reviews, (one) => stepsOf(one, state.dispatches).includes(event.step.n)).map((one) => changesOf(one, `The last review of step ${event.step.n}`))
        : areas.flatMap((area) => lastChange(reviews, (one) => one.scope === 'branch' && one.area === area)).map((one) => changesOf(one, `The last branch review of ${one.area}`));
      return [...investigated, ...asked];
    },
    reviewer: () => {
      if (event.scope === 'step') return doneBy(state, event.reviews ?? []);
      return [...leftBlock(state, task), ...rulingsBlock(state, task)];
    },
  };
  return [[`Base branch: ${state.base}`], ...(byRole[event.role]?.() ?? []), ...endedBlocks(state, event)];
}
