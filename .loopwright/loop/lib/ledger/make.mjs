/**
 * What it takes to write each event: `make[type](args, ctx)` gives `{ problems }` when the input
 * is no good, or `{ decide(state) }`, which gives `{ problems }` or `{ event, write? }` and is
 * run with the ledger locked. What is slow or does not depend on the ledger is done before that.
 */
import { safe } from '../../../tracker/lib/safe.mjs';
import { oneLine } from '../fields.mjs';
import { parseJson, readInput } from '../onboard-io.mjs';
import { checkEvent, problem } from './checks.mjs';
import { hashOf } from './approval.mjs';
import { BODIES, taskOf } from './events.mjs';
import { defaultBranch, headOf, isBranch } from './git.mjs';
import { LIVE, dispatchOf } from './keys.mjs';
import { readReturn } from './answer.mjs';
import { settlesProblems } from './settles.mjs';
import { shown } from './ids.mjs';
import { commandIn } from '../worker/state.mjs';

const problemsOf = (rule, errors) => ({ problems: errors.map((what) => problem(rule, what)) });
const checked = (state, event) => {
  const found = checkEvent(state, event);
  return found.length > 0 ? { problems: found } : { event };
};

/** The event with its body, or the problems of the body. `build(state, value)` makes the event. */
function withBody(type, args, ctx, build) {
  const parsed = parseJson(readInput(args.input, ctx));
  if (parsed.error) return problemsOf(type, [parsed.error]);
  const { errors, value } = BODIES[type](parsed.value, 'input');
  if (errors.length > 0) return problemsOf(type, errors);
  return { decide: (state) => build(state, value) };
}

/** A ruling that names only a task does not end a question of it: it is recorded, and the note says which dispatch it would have to name. */
function ruling(args, ctx) {
  return withBody('ruling', args, ctx, (state, value) => {
    const made = checked(state, { type: 'ruling', at: ctx.now.toISOString(), ...value });
    const settling = made.event ? settlesProblems(state, value, ctx.root) : [];
    if (settling.length > 0) return problemsOf('ruling', settling);
    const open = made.event && value.dispatch === undefined && value.task !== undefined ? state.tasks[value.task].asks.map(({ dispatch }) => dispatch) : [];
    if (open.length === 0) return made;
    return { ...made, notes: [`NOTE ruling: task ${shown(value.task)} has an open question at ${open.join(', ')}, and this ruling names only the task, so it stays open: name "dispatch": "${open[0]}" to end it`] };
  });
}

/** A force over a task that this RFC does not know is recorded, and says so: it counts only for a task of another RFC. */
function force(args, ctx) {
  return withBody('force', args, ctx, (state, value) => {
    const made = checked(state, { type: 'force', at: ctx.now.toISOString(), ...value });
    if (!made.event || state.tasks[value.over]?.registered) return made;
    return { ...made, notes: [`NOTE force: task ${shown(value.over)} is not registered in this RFC. It counts only if it is a task of another RFC of this repo.`] };
  });
}

const plain = (type, ctx) => (state, value) => checked(state, { type, at: ctx.now.toISOString(), ...value });

/** `base`: the one that the body gives, else the one that the ledger has, else the default branch of origin. */
function tasks(args, ctx) {
  return withBody('tasks', args, ctx, (state, value) => {
    const base = value.base ?? state.base ?? defaultBranch(ctx.root);
    if (base === null) return problemsOf('tasks', ['the branch that the RFC goes into is not known: this repo has no default branch of origin to read. Send "base" in the body.']);
    if (!isBranch(ctx.root, base)) return problemsOf('tasks', [`"${base}" is not the name of a branch`]);
    return checked(state, { type: 'tasks', at: ctx.now.toISOString(), base, tasks: value.tasks.map(taskOf) });
  });
}

// What the worker says a person told it is data from outside: one line, cut.
const told = (id, text) => `NOTE return: ${id} says the person told it, outside its brief: "${safe(oneLine(text), 200)}". Record it as a ruling. If it changes a criterion, register the task again and record that ruling as its approval.`;

// A dispatch that has a session is closed after it came back: the line to run is the last of the output.
const closing = (state, args, ctx) => (LIVE.includes(state.workers[args.dispatch]?.state)
  ? [`NOTE return: ${args.dispatch} still has a session: close it, which takes its settings file out and asks it to retire: ${commandIn(ctx.root, 'worker close <d> --rfc <n>', { dispatch: args.dispatch, rfc: args.rfc })}`]
  : []);

function giveBack(args, ctx) {
  const message = readInput(args.input, ctx);
  const head = headOf(ctx.root);
  return {
    decide(state) {
      const dispatch = dispatchOf(state, args.dispatch);
      const event = { type: 'return', at: ctx.now.toISOString(), dispatch: args.dispatch, head };
      if (dispatch === undefined) return checked(state, event);
      const read = readReturn(message, dispatch.role, dispatch.id);
      if (read.problems.length > 0) return { problems: read.problems };
      const made = checked(state, { ...event, answer: read.value });
      if (!made.event) return made;
      return { ...made, notes: [...(read.value.toldByPerson ? [told(args.dispatch, read.value.toldByPerson)] : []), ...closing(state, args, ctx)] };
    },
  };
}

/** The hash is the one of the task as the ledger has it now, and never one that the body brings. */
function approval(args, ctx) {
  return withBody('approval', args, ctx, (state, { task, dispatch, by, who, where }) => {
    const known = state.tasks[task]?.registered ? { hash: hashOf(state.tasks[task]) } : {};
    return checked(state, { type: 'approval', at: ctx.now.toISOString(), ...(task === undefined ? { dispatch } : { task, ...known }), by, who, where });
  });
}

export const make = {
  tasks,
  approval,
  return: giveBack,
  ruling,
  force,
  merged: (args, ctx) => withBody('merged', args, ctx, plain('merged', ctx)),
  closed: (args, ctx) => withBody('closed', args, ctx, plain('closed', ctx)),
};
