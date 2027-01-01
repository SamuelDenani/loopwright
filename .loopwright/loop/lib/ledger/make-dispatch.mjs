/** `loop ledger dispatch`: the prompt of the brief, and the record of who it was for. */
import { assemble, ground } from '../dispatch-prompt.mjs';
import { line } from '../fields.mjs';
import { parseJson, readInput } from '../onboard-io.mjs';
import { checkDispatch, checkWork } from './check-dispatch.mjs';
import { readTask } from './ids.mjs';
import { problem } from './checks.mjs';
import { headOf } from './git.mjs';
import { twinOf } from './keys.mjs';
import { factsOf } from './prompt-facts.mjs';
import { promptFile } from './where.mjs';

const fail = (problems) => ({ problems });

function eventOf({ ctx, id, prompt, built, reason, head }) {
  const { brief, area, others, model } = built.checked;
  return {
    type: 'dispatch', at: ctx.now.toISOString(), id, task: brief.task, role: brief.role, step: brief.step, fix: brief.fix, finding: brief.finding, investigation: brief.investigation, cause: brief.cause, scope: brief.scope, reviews: brief.reviews,
    area, others, persona: built.persona, model, modelReason: brief.modelReason, reason, paths: brief.paths, criteria: brief.criteria.map(({ id: one }) => one), head, prompt,
  };
}

const texts = (value) => (Array.isArray(value) ? value.filter((one) => typeof one === 'string') : []);

/** What the ledger can say about a brief that is not whole: its task, its criteria and what it reviews, from what it says. */
function partial(input, id) {
  const criteria = Array.isArray(input.criteria) ? input.criteria.map((one) => one?.id) : [];
  return { type: 'dispatch', id, task: readTask(input.task), criteria: texts(criteria), reviews: texts(input.reviews) };
}

/** The problems of the brief and, beside them, those of the ledger that do not need the rest of the brief. */
function bothKinds(parsed, problems) {
  const input = parsed.value;
  return {
    decide(state) {
      const own = input !== null && typeof input === 'object' && readTask(input.task) !== undefined ? checkWork(state, partial(input, state.next)) : [];
      return fail([...problems, ...own]);
    },
  };
}

/** `where` is `{ home, key, rfc }`: where the prompts go. */
export function makeDispatch(args, ctx, where) {
  const parsed = parseJson(readInput(args.input, ctx));
  if (parsed.error) return fail([problem('dispatch', parsed.error.replace('the input', 'the brief'))]);
  const said = args.reason === undefined ? { errors: [] } : line(args.reason, '--reason');
  if (said.errors.length > 0) return fail(said.errors.map((what) => problem('dispatch', what)));
  const { map, error } = ground(ctx.root);
  if (error) return fail([problem('brief', error)]);
  const built = assemble(ctx, map, parsed.value);
  if (built.problems) return bothKinds(parsed, built.problems);
  const head = headOf(ctx.root);
  return {
    decide(state) {
      const id = state.next;
      const prompt = promptFile(where.home, where.key, where.rfc, id);
      const event = eventOf({ ctx, id, prompt, built, reason: said.value, head });
      const found = checkDispatch(state, event, where.rfc);
      if (found.length > 0) return fail(found);
      const twin = event.reason === undefined ? undefined : twinOf(state, event);
      return { event: { ...event, replaces: twin?.id }, write: { path: prompt, text: built.build(factsOf(state, event)) } };
    },
  };
}
