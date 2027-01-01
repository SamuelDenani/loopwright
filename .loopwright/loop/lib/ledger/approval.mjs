/** What was approved: the hash of a task's text, and what a ledger says of the approval of each task. Pure. */
import { createHash } from 'node:crypto';
import { shown } from './ids.mjs';

export const sha = (text) => createHash('sha256').update(text).digest('hex');

/** The hash of what a person approves: title, paths, criteria and the text. Not `blockedBy` or labels, which order the work and do not say what it is. */
export const hashOf = ({ title, paths, criteria, textHash }) => sha(JSON.stringify([
  title, paths, criteria.map(({ id, action, effect, check }) => [id, action, effect, check]), textHash ?? null,
]));

/** `{ status: 'none' | 'ok' | 'changed', at, by, who, where }`: the last approval of a task, and whether it is of the text that the task has now. */
export function approvalOf(task) {
  if (task.approval === null) return { status: 'none' };
  const { hash, ...said } = task.approval;
  return { ...said, status: hash === hashOf(task) ? 'ok' : 'changed' };
}

const HOW = 'a person approves it as it is now by typing /execute-issue on it. Record that, or the words of whoever decided the change, with loop ledger approval. With neither, it waits for the person';

/** Why nothing is dispatched on the task: it has no approval, or its text is not the one that was approved. Empty when it may be. */
export function approvalProblems(task) {
  const { status, who, at } = approvalOf(task);
  if (status === 'none') return [`task ${shown(task.id)} has no approval on this ledger: ${HOW}`];
  return status === 'ok' ? [] : [`the text of task ${shown(task.id)} changed after it was approved by ${who} (${at}): ${HOW}`];
}
