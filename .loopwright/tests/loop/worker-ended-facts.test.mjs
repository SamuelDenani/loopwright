import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CODER_DONE, SLOW, ledgerFile, warm } from './ledger-support.mjs';
import { dispatchOf as dispatchedOf, isOpen } from '../../loop/lib/ledger/keys.mjs';
import { readLedger } from '../../loop/lib/ledger/record.mjs';
import { END, deadWorker } from './worker-end-support.mjs';
import { asLeader, openedShop } from './worker-answer-support.mjs';
import { coderBrief, dispatchOf, endedLine, eventsOf, outShop, returns } from './worker-ended-support.mjs';
import { workerEvents } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

describe('loop worker end, facts that a mutation showed untested', () => {
  it('ends once when it runs twice at the same time, and the other says the dispatch is not open', async () => {
    const shop = await openedShop();
    deadWorker(shop);
    const both = await Promise.all([asLeader(shop, END), asLeader(shop, END)]);
    expect(both.map(({ code }) => code).sort()).toEqual([0, 1]);
    expect(workerEvents(shop).filter(({ state }) => state === 'ended')).toHaveLength(1);
    expect(both.find(({ code }) => code === 1).out).toContain('d1 is not open');
  });

  it('tells the next brief that a worker made no commit, and that nothing was left', async () => {
    const root = await outShop();
    endedLine(root, 'd1', { head: eventsOf(root).find(({ type, id }) => type === 'dispatch' && id === 'd1').head, patch: undefined });
    const prompt = readFileSync(JSON.parse((await dispatchOf(root, coderBrief(1), '--json')).out).prompt, 'utf8');
    expect(prompt).toContain('It made no commit.');
    expect(prompt).toContain('Nothing was left uncommitted.');
  });

  it('does not end a dispatch that came back, whatever a worker line says after', async () => {
    const root = await outShop();
    await returns(root, 'd1', CODER_DONE);
    endedLine(root, 'd1');
    const one = dispatchedOf(readLedger(ledgerFile(root)).state, 'd1');
    expect(one.ended).toBeUndefined();
    expect(one.returned).not.toBeNull();
    expect(isOpen(one)).toBe(false);
  });
});
