/** `loop status [--rfc <N>] [--json]`: who is on what, what is blocked, what waits on the person, and the rulings. */
import { existsSync } from 'node:fs';
import { usage, takeFlag } from '../lib/onboard-io.mjs';
import { readRfc } from '../lib/ledger/ids.mjs';
import { readLedger } from '../lib/ledger/record.mjs';
import { counts, render, summaryOf, viewOf } from '../lib/ledger/status.mjs';
import { ledgerFile, ledgersOf, repoKey } from '../lib/ledger/where.mjs';
import { refused } from '../lib/refusal.mjs';

export const summary = 'Who is on what in each task of an RFC, what is blocked, what waits on the person, and the rulings. --rfc <N>, --json.';

const USAGE = 'loop status [--rfc <N>] [--json]';

function listing(ctx, key, json) {
  const views = ledgersOf(ctx.home, key).map((rfc) => {
    const file = ledgerFile(ctx.home, key, rfc);
    return viewOf(readLedger(file), { rfc, file });
  });
  if (json) return { code: 0, out: JSON.stringify({ ledgers: views.map((view) => ({ rfc: view.rfc, tasks: counts(view), torn: view.torn })) }) };
  return { code: 0, out: views.length === 0 ? 'There is no ledger in this repo.' : views.map(summaryOf).join('\n') };
}

function one(ctx, key, rfc, json) {
  const file = ledgerFile(ctx.home, key, rfc);
  const read = readLedger(file);
  if (!existsSync(file)) return { code: 0, out: json ? JSON.stringify({ rfc, ledger: null }) : `There is no ledger for RFC ${rfc} in this repo.` };
  const view = viewOf(read, { rfc, file });
  return { code: 0, out: json ? JSON.stringify(view) : render(view, ctx.now) };
}

export function run(argv, ctx) {
  const { rest, value } = takeFlag(argv, '--rfc');
  const json = rest.includes('--json');
  const stray = rest.some((arg) => arg !== '--json');
  const asked = argv.includes('--rfc');
  if (stray || (asked && readRfc(value) === undefined)) return usage(USAGE);
  const key = repoKey(ctx.root);
  if (key.problems) return refused(key.problems);
  return asked ? one(ctx, key, readRfc(value), json) : listing(ctx, key, json);
}
