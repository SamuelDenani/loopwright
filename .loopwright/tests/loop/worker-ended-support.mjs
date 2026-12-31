/** Shared by the tests of a worker that ended: the `ended` event as `loop worker end` writes it, and a coder dispatch that is out. */
import { appendFileSync } from 'node:fs';
import { CODER_DONE, coderBrief, dispatchOf, eventsOf, ledgerFile, registered, returns } from './ledger-support.mjs';
import { git } from './support.mjs';

const AT = '2026-01-02T03:04:05.000Z';

/** The ledger line of a worker that `loop worker end` ended, written by hand: `patch` is where it kept what was not committed. */
export function endedLine(root, id, more = {}) {
  const event = { type: 'worker', at: AT, dispatch: id, state: 'ended', cwd: root, session: 'fake-1', why: 'ended', head: git(root, 'rev-parse', 'HEAD').trim(), patch: `${root}/left-${id}.patch`, ...more };
  appendFileSync(ledgerFile(root), `${JSON.stringify(event)}\n`);
}

/** A shop with `d1` out, as a coder of step 1. */
export async function outShop() {
  const root = await registered();
  await dispatchOf(root, coderBrief(1));
  return root;
}

/** `d1` ended, `d2` for the same work out and ended, and so on up to `n` ended dispatches of step 1. */
export async function endedShop(n) {
  const root = await outShop();
  for (let at = 1; at <= n; at += 1) {
    if (at > 1) await dispatchOf(root, coderBrief(1), '--reason', 'its agent is gone');
    endedLine(root, `d${at}`);
  }
  return root;
}

export { CODER_DONE, coderBrief, dispatchOf, eventsOf, returns };
