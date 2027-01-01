/** What a line has to hold to be an event of its type. One that is JSON and lacks it is as good as torn. */
import { isTask } from './ids.mjs';

const text = (value) => typeof value === 'string';
const whole = Number.isInteger;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = Array.isArray;
const maybe = (check) => (value) => value === undefined || check(value);

const TASK = (value) => object(value) && isTask(value.id) && text(value.title) && [value.paths, value.blockedBy, value.criteria, value.labels].every(list) && maybe(text)(value.textHash);

const SHAPES = {
  tasks: { base: text, tasks: (value) => list(value) && value.every(TASK) },
  dispatch: {
    id: (value) => text(value) && /^d\d+$/.test(value), task: isTask, role: text, area: text,
    step: maybe((value) => object(value) && whole(value.n)), reviews: maybe(list), others: maybe(list), replaces: maybe(text),
  },
  return: { dispatch: text, answer: (value) => object(value) && text(value.outcome) },
  ruling: { question: text, decision: text, by: text, costIfWrong: text, task: maybe(isTask), dispatch: maybe(text), settles: maybe(list) },
  force: { task: isTask, over: isTask, said: text },
  merged: { task: isTask, pr: whole, commit: text, files: maybe(list) },
  closed: { task: isTask, why: text },
  // A task has the hash of what was approved and a plan has none: one of the two, never both and never neither.
  approval: {
    task: (value, event) => (value === undefined ? text(event.dispatch) : isTask(value) && text(event.hash) && event.dispatch === undefined),
    dispatch: maybe(text), hash: maybe(text), by: (value) => value === 'person' || value === 'agent', who: text, where: text,
  },
  // Written by `loop worker` only. `patch` and `head` are what an `ended` worker left: what it did not commit, and where its branch was.
  worker: {
    dispatch: (value) => text(value) && /^d\d+$/.test(value), state: (value) => ['opening', 'opened', 'waiting', 'failed', 'asked', 'ended', 'closed'].includes(value),
    cwd: text, session: maybe(text), why: maybe(text), patch: maybe(text), head: maybe(text),
  },
};

// What `loop ledger` takes: every event but the worker's, which only `loop worker` writes.
export const TYPES = Object.keys(SHAPES).filter((type) => type !== 'worker');

export const isEvent = (value) => object(value) && text(value.at) && Object.hasOwn(SHAPES, value.type)
  && Object.entries(SHAPES[value.type]).every(([field, check]) => check(value[field], value));
