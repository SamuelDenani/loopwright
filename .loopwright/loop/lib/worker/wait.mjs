/** `loop worker wait --rfc <N> [--timeout <seconds>]`: comes back as soon as a worker is anything but working, or when the time is up. */
import { setTimeout as pause } from 'node:timers/promises';
import { place } from '../ledger/place.mjs';
import { readLedger } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { parseWorker } from './args.mjs';
import { lineOf, lookAt, sessions } from './sessions.mjs';
import { WAIT_USAGE } from './usage.mjs';

const FILES_MS = 2000;
const LIST_MS = 15_000;
const DEFAULT_SECONDS = 540;
const KEEP_WAITING = ['working', 'unknown'];

export async function wait(argv, ctx) {
  const args = parseWorker(argv, { timeout: { type: 'string' } });
  const seconds = args?.values.timeout === undefined ? DEFAULT_SECONDS : Number(args.values.timeout);
  if (!args || args.id !== undefined || !/^\d+$/.test(String(args.values.timeout ?? DEFAULT_SECONDS))) return { code: 2, out: WAIT_USAGE };
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  // `clock` and `sleep` are the ctx's so that a test never waits for real.
  const clock = ctx.clock ?? Date.now;
  const sleep = ctx.sleep ?? ((ms) => pause(ms));
  const deadline = clock() + seconds * 1000;
  let list;
  let listedAt = -Infinity;
  for (;;) {
    const now = clock();
    if (now - listedAt >= LIST_MS) {
      list = sessions(ctx);
      listedAt = now;
    }
    const rows = lookAt(readLedger(found.file).state, args.rfc, list, now);
    if (rows.length === 0) return { code: 0, out: `No worker is open for RFC ${args.rfc}.` };
    if (now >= deadline || rows.some(({ state }) => !KEEP_WAITING.includes(state))) return { code: 0, out: rows.map(lineOf).join('\n') };
    await sleep(Math.min(FILES_MS, deadline - now));
  }
}
