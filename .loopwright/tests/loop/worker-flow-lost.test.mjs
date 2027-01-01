/** A leader is lost between `opening` and `opened`: a fresh one, that knows only the ledger, follows `worker status` and the line it prints, and ends with one session. */
import { beforeAll, describe, it, expect } from 'vitest';
import { RFC, SLOW, eventsOf } from './ledger-support.mjs';
import { PATHS, coderOf, dispatchIn, flowShop, loop, runPrinted, workerCall, worktree } from './worker-flow-support.mjs';

const seen = {};
let shop;

beforeAll(async () => {
  shop = await flowShop();
  worktree(shop, 61, 'card');
  seen.id = await dispatchIn(shop, 61, coderOf(61, PATHS[61]));
  // agentop answered nothing that can be read: the first leader is gone with the dispatch at `opening`.
  shop.fake.set({ claude: 'stderr-only' });
  seen.lost = await loop(shop, shop.trees[61], workerCall('open', seen.id));
  seen.states = () => eventsOf(shop.root).filter(({ type }) => type === 'worker').map(({ state }) => state);
  seen.lostStates = seen.states();
  shop.fake.set({ claude: 'ok' });
  // The fresh leader: the ledger says it is live, so `--reason` and `end` are no way; `worker status` says what is.
  seen.status = await loop(shop, shop.root, ['worker', 'status', '--rfc', String(RFC)]);
  seen.end = await loop(shop, shop.root, ['worker', 'end', seen.id, '--rfc', String(RFC)]);
  seen.again = await loop(shop, shop.trees[61], ['ledger', 'dispatch', '--rfc', String(RFC), '--input', '-', '--reason', 'its agent is gone'], JSON.stringify(coderOf(61, PATHS[61])));
  seen.ran = runPrinted(shop, seen.status.out);
  seen.after = await loop(shop, shop.root, ['worker', 'status', '--rfc', String(RFC)]);
}, SLOW);

describe('a leader that was lost while a worker was opening', () => {
  it('leaves the dispatch at opening, and the session not confirmed', () => {
    expect(seen.lost.code).toBe(1);
    expect(seen.lostStates).toEqual(['opening']);
  });

  it('is shown the way by `worker status`: open it again, in its worktree', () => {
    expect(seen.status.code).toBe(0);
    expect(seen.status.out).toMatch(new RegExp(`^${seen.id} opening: .*never make the dispatch again.*: cd ${shop.trees[61]} && node \\.loopwright/loop/cli\\.mjs worker open ${seen.id} --rfc ${RFC}$`));
  });

  it('is not shown a loop: `end` and `--reason` both say to open it again, or to wait, and write nothing', () => {
    expect(seen.end.code).toBe(1);
    expect(seen.again.code).toBe(1);
    expect(seen.again.out).toContain(`loop worker open ${seen.id} --rfc ${RFC}`);
  });

  it('ends with exactly one session, opened by the line as printed, which status then shows as working', () => {
    expect(seen.ran.code).toBe(0);
    expect(seen.ran.out).toBe(`${seen.id} opened as session fake-1`);
    expect(seen.states().at(-1)).toBe('opened');
    expect(shop.fake.rows()).toHaveLength(1);
    expect(seen.after.out).toMatch(new RegExp(`^${seen.id} working, session fake-1: `));
  });
});
