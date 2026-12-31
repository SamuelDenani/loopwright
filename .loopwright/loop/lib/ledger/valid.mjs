/** What a line has to hold to be an event of its type. One that is JSON and lacks it is as good as torn. */
const text = (value) => typeof value === 'string';
const whole = Number.isInteger;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = Array.isArray;
const maybe = (check) => (value) => value === undefined || check(value);

const TASK = (value) => object(value) && whole(value.id) && text(value.title) && [value.paths, value.blockedBy, value.criteria, value.labels].every(list);

const SHAPES = {
  tasks: { base: text, tasks: (value) => list(value) && value.every(TASK) },
  dispatch: {
    id: (value) => text(value) && /^d\d+$/.test(value), task: whole, role: text, area: text,
    step: maybe((value) => object(value) && whole(value.n)), reviews: maybe(list), others: maybe(list), replaces: maybe(text),
  },
  return: { dispatch: text, answer: (value) => object(value) && text(value.outcome) },
  ruling: { question: text, decision: text, by: text, costIfWrong: text, task: maybe(whole), dispatch: maybe(text), settles: maybe(list) },
  force: { task: whole, over: whole, said: text },
  merged: { task: whole, pr: whole, commit: text, files: maybe(list) },
  closed: { task: whole, why: text },
};

export const TYPES = Object.keys(SHAPES);

export const isEvent = (value) => object(value) && text(value.at) && Object.hasOwn(SHAPES, value.type)
  && Object.entries(SHAPES[value.type]).every(([field, check]) => check(value[field]));
