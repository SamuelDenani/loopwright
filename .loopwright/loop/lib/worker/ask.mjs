/** `loop worker ask <dispatch> --rfc <N>`: the one message to a worker that finished its turn with no answer. agentop has no command that sends one, so the leader sends it. */
import { place } from '../ledger/place.mjs';
import { record } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { parseWorker } from './args.mjs';
import { shown } from './check.mjs';
import { sessions, stateOf } from './sessions.mjs';
import { nextStep } from './state.mjs';
import { eventOf, lookup, problemOf } from './target.mjs';
import { ASK_USAGE } from './usage.mjs';
import { withWorkerLock } from './worker-lock.mjs';

const problem = problemOf('worker-ask');

const messageOf = (id) => `Your turn ended and ${id} has no answer yet. Hand it in now: run \`node .loopwright/loop/cli.mjs worker return ${id} --input -\` with your answer, fix what it refuses, and end the turn. If you cannot answer, answer needs-clarification or blocked and say why.`;

async function locked(ctx, found, args) {
  const seen = lookup(found.file, args.id);
  if (seen.why) return problem(seen.why);
  const { state, worker } = seen;
  const session = shown(worker.session);
  const ids = { dispatch: args.id, rfc: args.rfc, session, root: ctx.root, cwd: worker.cwd };
  if (worker.state === 'asked') return problem(`${args.id} was asked once already, and a second ask is refused. If it is silent again: ${nextStep('silent', { ...ids, asked: true })}`);
  const now = stateOf(state, args.id, sessions(ctx), ctx.now.getTime());
  if (now !== 'silent') return problem(`${args.id} is ${now}, and only a worker that is silent is asked: ${nextStep(now, ids)}`);
  const result = await record(found.file, () => ({ event: eventOf(ctx, args.id, worker, 'asked') }));
  if (result.problems) return refused(result.problems);
  return { code: 0, out: `${args.id} asked. Send this to session ${session} with your message tool:\n${messageOf(args.id)}` };
}

export async function ask(argv, ctx) {
  const args = parseWorker(argv);
  if (!args?.id) return { code: 2, out: ASK_USAGE };
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  return withWorkerLock(found.file, () => locked(ctx, found, args));
}
