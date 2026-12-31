import { beforeAll, describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { RFC, SLOW, dispatchOf, reviewBrief, textOf, warm } from './ledger-support.mjs';
import { fakeAgentop } from '../support/fake-agentop.mjs';
import { OUTCOMES, SESSION, asLeader, giveBack, openedShop, recordReturn } from './worker-answer-support.mjs';
import { END, EXITED, snapshot } from './worker-end-support.mjs';
import { answerOf } from './worker-answer-support.mjs';
import { open, settingsOf, workerEvents, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const CLOSE = ['close', 'd1', '--rfc', String(RFC)];
const retires = (shop) => shop.fake.calls().filter(({ args }) => args[1] === 'retire').map(({ args }) => args);

/** `d1` answered and recorded: the state in which a worker is closed. */
async function recorded() {
  const shop = await openedShop();
  await giveBack(shop, OUTCOMES.done);
  expect((await recordReturn(shop)).code).toBe(0);
  return shop;
}

describe('loop worker close (A5)', () => {
  it('retires the session, takes the settings file out, records closed, and keeps the run folder', async () => {
    const shop = await recorded();
    const { code, out } = await asLeader(shop, CLOSE);
    expect({ code, out }).toEqual({ code: 0, out: `d1 closed: session ${SESSION} retired, and the settings file is gone. The run folder stays until the worktree goes.` });
    expect(retires(shop)).toEqual([['session', 'retire', SESSION, '--json']]);
    expect(existsSync(settingsOf(shop))).toBe(false);
    expect(workerEvents(shop).at(-1)).toMatchObject({ state: 'closed', session: SESSION });
    expect(readFileSync(answerOf(shop), 'utf8')).toContain('"outcome":"done"');
  });

  it('is refused before ledger return, and nothing changes', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    const before = snapshot(shop, textOf);
    const { code, out } = await asLeader(shop, CLOSE);
    expect(code).toBe(1);
    expect(out).toContain('d1 has no answer on the ledger yet');
    expect(snapshot(shop, textOf)).toEqual(before);
    expect(retires(shop)).toEqual([]);
  });

  it('is refused for a dispatch that ended', async () => {
    const shop = await openedShop();
    shop.fake.set({ states: { [SESSION]: EXITED } });
    await asLeader(shop, END);
    expect((await asLeader(shop, CLOSE)).out).toContain('it ended without an answer');
  });

  it('exits 1 when agentop does not retire it, with the settings file gone all the same, and closes on the next call', async () => {
    const shop = await recorded();
    shop.fake.set({ killExit: 1 });
    const { code, out } = await asLeader(shop, CLOSE);
    expect(code).toBe(1);
    expect(out).toContain('did not retire');
    expect(existsSync(settingsOf(shop))).toBe(false);
    expect(workerEvents(shop).at(-1).state).toBe('opened');
    shop.fake.set({ killExit: 0 });
    expect((await asLeader(shop, CLOSE)).code).toBe(0);
    expect(workerEvents(shop).at(-1).state).toBe('closed');
  });
});

describe('loop worker close (A5) (2)', () => {
  it('counts a session that is already gone as retired, and does not ask agentop to retire it', async () => {
    const shop = await recorded();
    const empty = fakeAgentop({}, { AGENTOP_MANAGED_ID: 'session-1' });
    expect((await asLeader(shop, CLOSE, { env: empty.env })).code).toBe(0);
    expect(retires({ fake: empty })).toEqual([]);
    expect(workerEvents(shop).at(-1).state).toBe('closed');
  });

  it('says it is closed already, and retires nothing twice', async () => {
    const shop = await recorded();
    await asLeader(shop, CLOSE);
    expect(await asLeader(shop, CLOSE)).toEqual({ code: 0, out: 'd1 is closed already.' });
    expect(retires(shop)).toHaveLength(1);
  });
});

describe('loop worker close, the settings file', () => {
  it('stays when a person made it, and the session is retired all the same', async () => {
    const shop = await recorded();
    writeFileSync(settingsOf(shop), '{"theme":"mine"}');
    expect((await asLeader(shop, CLOSE)).code).toBe(0);
    expect(readFileSync(settingsOf(shop), 'utf8')).toBe('{"theme":"mine"}');
  });

  it('stays while another worker is open in the same worktree, and goes with the last one', async () => {
    const shop = await workerShop({ reviewer: true });
    await dispatchOf(shop.root, reviewBrief(['d1'], { scope: 'step' }));
    await open(shop, 'd2');
    await open(shop, 'd3');
    for (const id of ['d2', 'd3']) {
      await giveBack(shop, { outcome: 'blocked', waitsFor: 'The migration.' }, id);
      await recordReturn(shop, id);
    }
    expect((await asLeader(shop, ['close', 'd2', '--rfc', String(RFC)])).code).toBe(0);
    expect(existsSync(settingsOf(shop))).toBe(true);
    expect((await asLeader(shop, ['close', 'd3', '--rfc', String(RFC)])).code).toBe(0);
    expect(existsSync(settingsOf(shop))).toBe(false);
  });

  it('is a usage error with no dispatch or no rfc', async () => {
    const shop = await openedShop();
    expect(await asLeader(shop, ['close', 'd1'])).toEqual({ code: 2, out: 'Usage: loop worker close <dispatch> --rfc <N>' });
  });
});
