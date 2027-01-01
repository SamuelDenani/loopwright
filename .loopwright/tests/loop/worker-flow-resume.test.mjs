/** Resuming in the other kind of session, with no setting and no flag: a plain session and a managed one see the same ledger. */
import { join } from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { RFC, SLOW, eventsOf } from './ledger-support.mjs';
import { PATHS, coderOf, dispatchIn, flowShop, handIn, loop, skillCall, workerCall, worktree } from './worker-flow-support.mjs';
import { sessions } from './worker-flow-follow.mjs';

const rfc = String(RFC);
const REASON = ['--reason', 'its agent is gone'];
const seen = { plainToManaged: {}, managedToPlain: {} };

/** The shop as seen from a session that Agentistics did not open: the same fake on the PATH, with no managed id. */
const plainOf = (shop) => ({ ...shop, env: { PATH: shop.fake.env.PATH } });
const redo = (shop, task) => loop(shop, shop.trees[task], ['ledger', 'dispatch', '--rfc', rfc, '--input', '-', ...REASON], JSON.stringify(coderOf(task, PATHS[task])));

beforeAll(async () => {
  const one = seen.plainToManaged;
  one.shop = await flowShop({ settings: false });
  worktree(one.shop, 61, 'card');
  const plain = plainOf(one.shop);
  one.id = await dispatchIn(plain, 61, coderOf(61, PATHS[61]));
  one.again = await redo(one.shop, 61);
  one.againId = /^id: (d\d+)$/m.exec(one.again.out)?.[1];
  one.opened = await loop(one.shop, one.shop.trees[61], workerCall('open', one.againId));

  const two = seen.managedToPlain;
  two.shop = await flowShop({ settings: false });
  worktree(two.shop, 61, 'card');
  two.id = await dispatchIn(two.shop, 61, coderOf(61, PATHS[61]));
  two.open = await loop(two.shop, two.shop.trees[61], workerCall('open', two.id));
  two.live = await redo(two.shop, 61);
  const plain2 = plainOf(two.shop);
  two.status = await loop(plain2, plain2.root, ['worker', 'status', '--rfc', rfc]);
  two.waiting = await loop(plain2, plain2.root, [...workerCall('wait', two.id), '--timeout', '0']);
  two.handed = await handIn(plain2, 61, two.id);
  two.answered = await loop(plain2, plain2.root, [...workerCall('wait', two.id), '--timeout', '0']);
  const file = join(two.shop.trees[61], '.loopwright/run', two.id, 'answer.md');
  two.recorded = await loop(plain2, two.shop.trees[61], skillCall('ledger', 'return', { '<RFC>': rfc, '<id>': two.id, '<message file>': file }));
  two.closed = await loop(plain2, two.shop.trees[61], workerCall('close', two.id));
}, SLOW);

describe('a dispatch left open by a plain session', () => {
  it('is made again by a managed session, and opens as a worker', () => {
    const { shop, again, againId, opened } = seen.plainToManaged;
    expect(again.code).toBe(0);
    expect(againId).toBe('d2');
    expect(opened.code).toBe(0);
    expect(sessions(shop)).toHaveLength(1);
    expect(eventsOf(shop.root).filter(({ type }) => type === 'worker').map(({ state }) => state)).toContain('opened');
  });
});

describe('a worker left live by a managed session', () => {
  it('is listed, waited for, recorded and closed from a plain session', () => {
    const { status, waiting, handed, answered, recorded, closed } = seen.managedToPlain;
    expect(status.code).toBe(0);
    expect(status.out).toMatch(/^d1 /m);
    expect(waiting.out).toMatch(/^d1 /m);
    expect(handed.code).toBe(0);
    expect(answered.out).toMatch(/^d1 answered/);
    expect(recorded.out).toMatch(/^recorded return of d1: done/);
    expect(closed.code).toBe(0);
  });

  it('refuses another agent for the same dispatch while it is live', () => {
    const { live } = seen.managedToPlain;
    expect(live.code).toBe(1);
    expect(live.out).toMatch(/worker d1 is still live \((opened|asked)\).*wait for it, or end it first with loop worker end d1 --rfc 12/);
  });
});
