/**
 * What it takes to write each event: `make[type](args, ctx)` gives `{ problems }` when the input
 * is no good, or `{ decide(state) }`, which gives `{ problems }` or `{ event, write? }` and is
 * run with the ledger locked. What is slow or does not depend on the ledger is done before that.
 */
import { parseJson, readInput } from '../onboard-io.mjs';
import { checkEvent, problem } from './checks.mjs';
import { BODIES, taskOf } from './events.mjs';
import { defaultBranch, headOf } from './git.mjs';
import { readReturn } from './answer.mjs';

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

const plain = (type, ctx) => (state, value) => checked(state, { type, at: ctx.now.toISOString(), ...value });

/** `base`: the one that the body gives, else the one that the ledger has, else the default branch of origin. */
function tasks(args, ctx) {
  return withBody('tasks', args, ctx, (state, value) => {
    const base = value.base ?? state.base ?? defaultBranch(ctx.root);
    if (base === null) return problemsOf('tasks', ['the branch that the RFC goes into is not known: this repo has no default branch of origin to read. Send "base" in the body.']);
    return checked(state, { type: 'tasks', at: ctx.now.toISOString(), base, tasks: value.tasks.map(taskOf) });
  });
}

function giveBack(args, ctx) {
  const message = readInput(args.input, ctx);
  const head = headOf(ctx.root);
  return {
    decide(state) {
      const dispatch = state.dispatches[args.dispatch];
      const event = { type: 'return', at: ctx.now.toISOString(), dispatch: args.dispatch, head };
      if (dispatch === undefined) return checked(state, event);
      const read = readReturn(message, dispatch.role, dispatch.id);
      if (read.problems.length > 0) return { problems: read.problems };
      return checked(state, { ...event, answer: read.value });
    },
  };
}

export const make = {
  tasks,
  return: giveBack,
  ruling: (args, ctx) => withBody('ruling', args, ctx, plain('ruling', ctx)),
  force: (args, ctx) => withBody('force', args, ctx, plain('force', ctx)),
  merged: (args, ctx) => withBody('merged', args, ctx, plain('merged', ctx)),
  closed: (args, ctx) => withBody('closed', args, ctx, plain('closed', ctx)),
};
