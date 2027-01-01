/** `loop worker status --rfc <N> [--json]`: what each worker that is open is doing, and what the leader does about it. */
import { place } from '../ledger/place.mjs';
import { readLedger } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { parseWorker } from './args.mjs';
import { lineOf, lookAt, sessions } from './sessions.mjs';
import { STATUS_USAGE } from './usage.mjs';

export function status(argv, ctx) {
  const args = parseWorker(argv.filter((arg) => arg !== '--json'));
  if (!args || args.id !== undefined) return { code: 2, out: STATUS_USAGE };
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  const rows = lookAt(readLedger(found.file).state, { rfc: args.rfc, root: ctx.root }, sessions(ctx), ctx.now.getTime());
  if (argv.includes('--json')) return { code: 0, out: JSON.stringify(rows) };
  return { code: 0, out: rows.length === 0 ? `No worker is open for RFC ${args.rfc}.` : rows.map(lineOf).join('\n') };
}
