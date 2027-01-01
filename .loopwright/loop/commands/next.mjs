/** `loop next --rfc <N> [--json]`: which tasks may start together, worked out from what the ledgers record. */
import { readConfig } from '../lib/gate.mjs';
import { maxParallel } from '../lib/parallel.mjs';
import { takeFlag, usage } from '../lib/onboard-io.mjs';
import { refused } from '../lib/refusal.mjs';
import { readRfc } from '../lib/ledger/ids.mjs';
import { law } from '../lib/ledger/next.mjs';
import { render, viewOf } from '../lib/ledger/next-text.mjs';
import { freeOf, isFinished, readRepo, runningOf, sharedOf, tornNotes } from '../lib/ledger/repo.mjs';

export const summary = 'What may start now: blockers done, paths apart from what runs, room under loop.maxParallel. --rfc <N>, --json.';

const USAGE = 'loop next --rfc <N> [--json]';

const none = (rfc, json) => ({ code: 0, out: json ? JSON.stringify({ rfc, ledger: null }) : `There is no ledger for RFC ${rfc} in this repo.` });

export function run(argv, ctx) {
  const { rest, value } = takeFlag(argv, '--rfc');
  const json = rest.includes('--json');
  if (rest.some((arg) => arg !== '--json') || readRfc(value) === undefined) return usage(USAGE);
  const limit = maxParallel(readConfig(ctx.root));
  if (limit.problem) return refused([limit.problem]);
  const repo = readRepo(ctx);
  if (repo.problems) return refused(repo.problems);
  const rfc = readRfc(value);
  const own = repo.ledgers.find((one) => one.rfc === rfc);
  if (own === undefined) return none(rfc, json);
  const { ledgers } = repo;
  const running = runningOf(ledgers);
  const view = viewOf({
    rfc, limit: limit.value, finished: isFinished(own), running, torn: own.torn,
    law: law({ tasks: freeOf(own), running, limit: limit.value, shared: sharedOf(ctx.root), forces: own.state.forces }),
  });
  if (json) return { code: 0, out: JSON.stringify(view) };
  if (view.finished) return { code: 0, out: `RFC ${rfc} is finished: every task is merged or closed.` };
  return { code: 0, out: [render(view), ...tornNotes(ledgers)].join('\n') };
}
