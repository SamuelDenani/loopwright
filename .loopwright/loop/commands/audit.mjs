/** `loop audit [--rfc <N>]`: what is stale in the map and the personas, and with an RFC, what its ledger and its merges say. Writes nothing. */
import { existsSync } from 'node:fs';
import { rfcItems } from '../lib/audit/rfc.mjs';
import { mapItems } from '../lib/audit/map.mjs';
import { readLedger } from '../lib/ledger/record.mjs';
import { place } from '../lib/ledger/place.mjs';
import { readMap } from '../lib/map.mjs';
import { takeFlag, usage } from '../lib/onboard-io.mjs';
import { refused } from '../lib/refusal.mjs';

export const summary = 'What is stale in the map and the personas, one line each, and with --rfc <N> the state of its ledger. Writes nothing. Exit 1 when something is wrong.';

const USAGE = 'loop audit [--rfc <N>]';
const CLEAN = 'Nothing is stale in the map or the personas.';

const lineOf = ({ note, label = 'STALE', kind, area, what, fix }) => {
  const text = `${what}`.replace(/\s+/g, ' ');
  return note ? `NOTE ${kind} ${area}: ${text}.` : `${label} ${kind} ${area}: ${text}. Fix: ${fix}`;
};

/** The problems first and the notes after: a note is no problem on its own. */
function render(items, rfc) {
  const problems = items.filter(({ note }) => !note);
  const holds = rfc === undefined ? [] : [`RFC ${rfc} adds up: every task ended, nothing is open, every criterion was met, and no merge touched a file outside its task.`];
  const body = problems.length === 0 ? [CLEAN, ...holds] : [];
  return { code: problems.length > 0 ? 1 : 0, out: [...problems.map(lineOf), ...body, ...items.filter(({ note }) => note).map(lineOf)].join('\n') };
}

/** `{ asked, rfc }`, or null for an argument that the command does not take. */
function argumentsOf(argv) {
  const { rest, value } = takeFlag(argv, '--rfc');
  const asked = argv.includes('--rfc');
  return rest.length > 0 || (asked && !/^[1-9]\d*$/.test(value ?? '')) ? null : { asked, rfc: asked ? Number(value) : undefined };
}

export function run(argv, ctx) {
  const args = argumentsOf(argv);
  if (args === null) return usage(USAGE);
  const map = readMap(ctx.root);
  if (map === null) return { code: 2, out: 'loop audit: there is no .loopwright/map.yml: run /onboard first' };
  const found = args.asked ? place(ctx, args.rfc) : {};
  if (found.problems) return refused(found.problems);
  if (args.asked && !existsSync(found.file)) return { code: 2, out: `loop audit: there is no ledger for RFC ${args.rfc} in this repo` };
  const items = [...mapItems(ctx.root, map), ...(args.asked ? rfcItems(readLedger(found.file), args.rfc, ctx.root) : [])];
  return render(items, args.rfc);
}
