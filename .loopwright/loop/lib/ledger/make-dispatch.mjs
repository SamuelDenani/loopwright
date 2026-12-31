/** `loop ledger dispatch`: the prompt of the brief, and the record of who it was for. */
import { assemble, ground } from '../dispatch-prompt.mjs';
import { line } from '../fields.mjs';
import { parseJson, readInput } from '../onboard-io.mjs';
import { checkEvent, problem } from './checks.mjs';
import { headOf } from './git.mjs';
import { promptFile } from './where.mjs';

const fail = (problems) => ({ problems });

function eventOf({ ctx, id, prompt, built, reason, head }) {
  const { brief, area, others, model } = built.checked;
  return {
    type: 'dispatch', at: ctx.now.toISOString(), id, task: brief.task, role: brief.role, step: brief.step, fix: brief.fix, scope: brief.scope, reviews: brief.reviews,
    area, others, persona: built.persona, model, modelReason: brief.modelReason, reason, paths: brief.paths, criteria: brief.criteria.map(({ id: one }) => one), head, prompt,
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
  if (built.problems) return fail(built.problems);
  const head = headOf(ctx.root);
  return {
    decide(state) {
      const id = state.next;
      const prompt = promptFile(where.home, where.key, where.rfc, id);
      const event = eventOf({ ctx, id, prompt, built, reason: said.value, head });
      const found = checkEvent(state, event);
      return found.length > 0 ? fail(found) : { event, write: { path: prompt, text: built.prompt } };
    },
  };
}
