/** The Approval part of a PR body: who approved the task and who accepted its plan, as they reported it. An agent is never written as a person. */
import { approvalOf } from './approval.mjs';
import { outcomeOf } from './keys.mjs';

const byWhom = ({ by, who, where }, quoted) => (by === 'agent' ? `an agent, ${quoted(who)}, not by a person (${quoted(where)})` : `a person, ${quoted(who)} (${quoted(where)})`);

/** The plan is that of the last planner that came back done, and what is said of it is what was recorded for that one. */
function planOf(state, task, quoted) {
  const planner = task.dispatches.map((id) => state.dispatches[id]).filter((one) => one.role === 'planner' && outcomeOf(one) === 'done' && !one.replacedBy).at(-1);
  if (planner === undefined) return 'no plan';
  return state.accepted[planner.id] ? `accepted by ${byWhom(state.accepted[planner.id], quoted)}` : 'not recorded';
}

export function approvalPart(state, task, quoted) {
  const found = approvalOf(task);
  const was = found.status === 'changed' ? 'the text changed after it was approved by' : 'approved by';
  const text = found.status === 'none' ? 'no approval is recorded' : `${was} ${byWhom(found, quoted)}`;
  return ['## Approval', '', `- Text and criteria: ${text}.`, `- Plan: ${planOf(state, task, quoted)}.`];
}
