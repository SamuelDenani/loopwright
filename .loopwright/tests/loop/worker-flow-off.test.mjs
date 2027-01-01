/**
 * A3: Agentistics goes off in the middle of a wave. The answer in hand is recorded, nothing new opens, the message
 * names the way on, and a worker that cannot be seen is never taken for a dead one.
 */
import { beforeAll, describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { RFC, SLOW, eventsOf } from './ledger-support.mjs';
import { sessions, startWave } from './worker-flow-follow.mjs';
import { closeNote, flowShop, handIn, loop, skillCall, workerCall } from './worker-flow-support.mjs';

let shop;
const seen = {};
const ask = (verb, id) => loop(shop, verb === 'close' ? shop.trees[61] : shop.root, workerCall(verb, id));

beforeAll(async () => {
  shop = await flowShop();
  await startWave(shop, seen);
  await handIn(shop, 61, seen.a1);
  shop.fake.set({ listExit: 1, killExit: 1 });
  seen.status = await loop(shop, shop.root, ['worker', 'status', '--rfc', String(RFC)]);
  seen.waiting = await loop(shop, shop.root, [...workerCall('wait', seen.a1), '--timeout', '0']);
  const file = join(shop.trees[61], '.loopwright/run', seen.a1, 'answer.md');
  seen.recorded = await loop(shop, shop.trees[61], skillCall('ledger', 'return', { '<RFC>': String(RFC), '<id>': seen.a1, '<message file>': file }));
  seen.closed = await ask('close', seen.a1);
  seen.ended = await ask('end', seen.b1);
  seen.opened = await loop(shop, shop.trees[61], workerCall('open', seen.a2));
}, SLOW);

const states = (out) => out.split('\n').map((line) => line.split(',')[0]);

describe('Agentistics goes off in the middle of a wave (A3)', () => {
  it('records the answer that is in hand, and still says answered, whatever the list says', () => {
    expect(states(seen.status.out)[0]).toBe('d1 answered');
    expect(states(seen.waiting.out)[0]).toBe('d1 answered');
    expect(seen.recorded.out).toBe(`recorded return of d1: done\n${closeNote(shop, 61, 'd1')}`);
  });

  it('never takes the worker that it cannot see for a dead one: unknown, and not ended', () => {
    expect(states(seen.status.out)[1]).toBe('d2 unknown');
    expect(seen.ended.code).toBe(1);
    expect(seen.ended.out).toMatch(/d2 is unknown, and only a worker that is ended, lost, or silent after it was asked is ended here/);
    expect(eventsOf(shop.root).filter(({ type, state }) => type === 'worker' && state === 'ended')).toEqual([]);
  });

  it('opens nothing: no session, no settings file, no run folder for the dispatch that waited, and the message names the way on', () => {
    expect(seen.opened.code).toBe(1);
    expect(seen.opened.out).toContain('--workers subagent');
    expect(sessions(shop)).toHaveLength(2);
    expect(existsSync(join(shop.trees[61], '.loopwright/run', seen.a2))).toBe(false);
  });

  it('closes what it can: the settings file of the answered worker is gone, and the call says to run it again', () => {
    expect(seen.closed.code).toBe(1);
    expect(seen.closed.out).toMatch(/The settings file is gone all the same: run this again when agentop answers/);
    expect(existsSync(join(shop.trees[61], '.claude/settings.local.json'))).toBe(false);
    expect(existsSync(join(shop.trees[62], '.claude/settings.local.json'))).toBe(true);
  });
});
