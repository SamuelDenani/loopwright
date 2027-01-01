/** `status`, `wait`, `close` and `ledger return` work whatever the setting says: only `open` and `check` read it. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { RFC, SLOW } from './ledger-support.mjs';
import { startWave } from './worker-flow-follow.mjs';
import { closeNote, flowShop, handIn, loop, skillCall, workerCall } from './worker-flow-support.mjs';

const seen = {};
let shop;

beforeAll(async () => {
  shop = await flowShop();
  await startWave(shop, seen);
  await handIn(shop, 61, seen.a1);
  writeFileSync(join(shop.home, '.loopwright/config.yml'), 'workers:\n  provider: subagent\n');
  seen.status = await loop(shop, shop.root, ['worker', 'status', '--rfc', String(RFC)]);
  seen.waiting = await loop(shop, shop.root, [...workerCall('wait', seen.a1), '--timeout', '0']);
  const file = join(shop.trees[61], '.loopwright/run', seen.a1, 'answer.md');
  seen.recorded = await loop(shop, shop.trees[61], skillCall('ledger', 'return', { '<RFC>': String(RFC), '<id>': seen.a1, '<message file>': file }));
  seen.closed = await loop(shop, shop.trees[61], workerCall('close', seen.a1));
  seen.opened = await loop(shop, shop.trees[61], workerCall('open', seen.a2));
}, SLOW);

describe('with the setting at subagent after a worker was opened', () => {
  it('looks, waits, records and closes as before', () => {
    expect(seen.status.code).toBe(0);
    expect(seen.status.out).toMatch(/^d1 answered/);
    expect(seen.waiting.out).toMatch(/^d1 answered/);
    expect(seen.recorded.out).toBe(`recorded return of d1: done\n${closeNote(shop, 61, 'd1')}`);
    expect(seen.closed.code).toBe(0);
  });

  it('refuses only the opening of a new one, and says that it would be a subagent', () => {
    expect(seen.opened.code).toBe(1);
    expect(seen.opened.out).toMatch(/is opened as a subagent, because workers is subagent/);
  });
});
