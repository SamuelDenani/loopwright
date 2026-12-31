/** What was approved: the hash of a task's text, and what a ledger says of the approval of each task. Pure. */
import { createHash } from 'node:crypto';

export const sha = (text) => createHash('sha256').update(text).digest('hex');

/** The hash of what a person approves: title, paths, criteria and the text. Not `blockedBy` or labels, which order the work and do not say what it is. */
export const hashOf = ({ title, paths, criteria, textHash }) => sha(JSON.stringify([
  title, paths, criteria.map(({ id, action, effect, check }) => [id, action, effect, check]), textHash ?? null,
]));
