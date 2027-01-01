/** `loop worker wait --rfc <N> [--timeout <seconds>]`: comes back as soon as a worker is anything but working, or when the time is up. Workers that no wait can change are printed, and never waited for. */
import { setTimeout as pause } from 'node:timers/promises';
import { place } from '../ledger/place.mjs';
import { readLedger } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { parseWorker } from './args.mjs';
import { lineOf, lookAt, sessions } from './sessions.mjs';
import { STANDING } from './state.mjs';
import { WAIT_USAGE } from './usage.mjs';

const FILES_MS = 2000;
const LIST_MS = 15_000;
const DEFAULT_SECONDS = 540;
const KEEP_WAITING = ['working', 'unknown'];

/** `{ rfc, seconds, told }`, or undefined for arguments that are not those of the command. `told`: the dispatches whose worker waits for a person who was told. */
function parse(argv) {
  const args = parseWorker(argv, { timeout: { type: 'string' }, told: { type: 'string', multiple: true } });
  const seconds = args?.values.timeout ?? String(DEFAULT_SECONDS);
  const told = args?.values.told ?? [];
  return args && args.id === undefined && /^\d+$/.test(seconds) && told.every((id) => /^d\d+$/.test(id)) ? { rfc: args.rfc, seconds: Number(seconds), told: new Set(told) } : undefined;
}

/** Rows that no wait can change are printed, never waited for: when they are all that is left, or the time is up, it comes back. */
function isDone(rows, told, timedOut) {
  const changing = rows.filter(({ state }) => !STANDING.includes(state));
  return timedOut || changing.length === 0 || changing.some((row) => comesBack(row, told));
}

/** A worker that waits for the person is a reason to come back, once: not again when the person was told of it. */
const comesBack = ({ dispatch, state }, told) => !KEEP_WAITING.includes(state) && !(state === 'needs-person' && told.has(dispatch));

export async function wait(argv, ctx) {
  const args = parse(argv);
  if (!args) return { code: 2, out: WAIT_USAGE };
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  // `clock` and `sleep` are the ctx's so that a test never waits for real.
  const clock = ctx.clock ?? Date.now;
  const sleep = ctx.sleep ?? ((ms) => pause(ms));
  const deadline = clock() + args.seconds * 1000;
  let list;
  let listedAt = -Infinity;
  for (;;) {
    const now = clock();
    if (now - listedAt >= LIST_MS) [list, listedAt] = [sessions(ctx), now];
    const rows = lookAt(readLedger(found.file).state, { rfc: args.rfc, root: ctx.root }, list, now);
    if (rows.length === 0) return { code: 0, out: `No worker is open for RFC ${args.rfc}.` };
    if (isDone(rows, args.told, now >= deadline)) return { code: 0, out: rows.map(lineOf).join('\n') };
    await sleep(Math.min(FILES_MS, deadline - now));
  }
}
