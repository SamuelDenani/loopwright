/** A dispatch is not made again with `--reason` while its worker is live: the line says to wait for it or to end it. */
import { beforeAll, describe, it, expect } from 'vitest';
import { RFC, SLOW } from './ledger-support.mjs';
import { startWave } from './worker-flow-follow.mjs';
import { PATHS, coderOf, flowShop, loop } from './worker-flow-support.mjs';

const seen = {};

beforeAll(async () => {
  const shop = await flowShop();
  await startWave(shop, seen);
  const again = JSON.stringify(coderOf(61, PATHS[61]));
  seen.again = await loop(shop, shop.trees[61], ['ledger', 'dispatch', '--rfc', String(RFC), '--input', '-', '--reason', 'its agent is gone'], again);
}, SLOW);

describe('`ledger dispatch --reason` while the worker of the dispatch is live', () => {
  it('is refused, and the line says to wait for it or to `worker end` it, with the number of the RFC', () => {
    expect(seen.again.code).toBe(1);
    expect(seen.again.out).toBe(`REFUSED dispatch: worker d1 is still live (opened), so its agent is not gone: wait for it, or end it first with loop worker end d1 --rfc ${RFC}`);
  });
});
