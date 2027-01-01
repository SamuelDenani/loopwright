import { beforeAll, describe, it, expect } from 'vitest';
import { appendFileSync, realpathSync } from 'node:fs';
import { fakeAgentop } from '../support/fake-agentop.mjs';
import { RFC, SLOW, ledgerFile, warm } from './ledger-support.mjs';
import { OUTCOMES, SESSION, asLeader, giveBack, later, listing, openedShop, recordReturn } from './worker-answer-support.mjs';

beforeAll(warm, SLOW);

const STATUS = ['status', '--rfc', String(RFC)];
const STEP = (command) => `&& node .loopwright/loop/cli.mjs ${command}`;
const row = (status, activity) => ({ status, activity });

/** The state that `loop worker status` says for d1, `minutes` after it was opened. */
async function stateOf(shop, minutes = 5) {
  const { code, out } = await asLeader(shop, STATUS, { now: later(minutes) });
  expect(code).toBe(0);
  return out;
}

describe('loop worker status, one case for each state (A2)', () => {
  it.each([
    ['working', row('running', 'working'), 'working', STEP(`worker wait --rfc ${RFC}`)],
    ['needs-person', row('running', 'waiting-approval'), 'needs-person', `tell the person that session ${SESSION} waits for an approval in its window, and never answer for the person`],
    ['silent', row('running', 'waiting'), 'silent', STEP(`worker ask d1 --rfc ${RFC}`)],
    ['ended, by its status', row('exited', 'exited'), 'ended', STEP(`worker end d1 --rfc ${RFC}`)],
    ['ended, by its activity', row('running', 'exited'), 'ended', STEP(`worker end d1 --rfc ${RFC}`)],
    ['lost', row('lost', 'working'), 'lost', STEP(`worker end d1 --rfc ${RFC}`)],
    ['unknown, for a row that is not ours', row('external', 'working'), 'unknown', STEP(`worker status --rfc ${RFC}`)],
    ['unknown, for an activity that nobody knows', row('running', 'thinking'), 'unknown', STEP(`worker status --rfc ${RFC}`)],
  ])('%s', async (_name, listed, state, step) => {
    const shop = await openedShop();
    listing(shop, listed);
    const out = await stateOf(shop);
    expect(out.startsWith(`d1 ${state}, session ${SESSION}: `)).toBe(true);
    expect(out).toContain(step);
  });

  it('is working, and not silent, in the first minute after it was opened', async () => {
    const shop = await openedShop();
    listing(shop, row('running', 'waiting'));
    expect(await stateOf(shop, 0.5)).toContain('d1 working');
  });

  it('is ended when the list was read and does not have it', async () => {
    const shop = await openedShop();
    const empty = fakeAgentop({}, { AGENTOP_MANAGED_ID: 'session-1' });
    expect((await asLeader(shop, STATUS, { now: later(5), env: empty.env })).out).toContain('d1 ended');
  });

  it.each([
    ['exits', { listExit: 1 }],
    ['says unavailable', { unavailable: 'Agentistics is starting' }],
  ])('is unknown, and never ended, when the list of sessions %s', async (_name, config) => {
    const shop = await openedShop();
    shop.fake.set({ ...config, states: { [SESSION]: row('exited', 'exited') } });
    const out = await stateOf(shop);
    expect(out).toContain('d1 unknown');
    expect(out).not.toContain('ended');
  });
});

describe('loop worker status, one case for each state (A2) (2)', () => {
  it('is answered, whatever the session does, and says to record it, where the ledger checks it', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    listing(shop, row('lost', 'working'));
    const wt = realpathSync(shop.wt);
    expect(await stateOf(shop)).toContain(`d1 answered, session ${SESSION}: record it in its worktree, where the ledger checks it: cd ${wt} ${STEP(`ledger return --dispatch d1 --input ${wt}/.loopwright/run/d1/answer.md --rfc ${RFC}`)}`);
  });

  it('is silent twice, and ended in what the leader does, once it was asked and is silent again', async () => {
    const shop = await openedShop();
    listing(shop, row('running', 'waiting'));
    await asLeader(shop, ['ask', 'd1', '--rfc', String(RFC)], { now: later(2) });
    expect(await stateOf(shop, 4)).toContain(`silent twice, so it is ended: cd ${shop.root} ${STEP(`worker end d1 --rfc ${RFC}`)}`);
  });
});

describe('loop worker status, what it lists and how', () => {
  it('says so when no worker is open, and for a dispatch that came back and was closed', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    await recordReturn(shop);
    await asLeader(shop, ['close', 'd1', '--rfc', String(RFC)]);
    expect(await asLeader(shop, STATUS)).toEqual({ code: 0, out: `No worker is open for RFC ${RFC}.` });
  });

  it('gives the same as JSON', async () => {
    const shop = await openedShop();
    const { out } = await asLeader(shop, [...STATUS, '--json'], { now: later(5) });
    expect(JSON.parse(out)).toEqual([{ dispatch: 'd1', state: 'working', session: SESSION, next: `keep waiting: cd ${shop.root} ${STEP(`worker wait --rfc ${RFC}`)}` }]);
  });

  it('shows a session id that is not text as one line, cut short', async () => {
    const shop = await openedShop();
    const event = { type: 'worker', at: later(1).toISOString(), dispatch: 'd1', state: 'opened', cwd: shop.wt, session: `x\nINJECTED ${'y'.repeat(300)}` };
    appendFileSync(ledgerFile(shop.root), `${JSON.stringify(event)}\n`);
    const { out } = await asLeader(shop, STATUS, { now: later(5) });
    expect(out.split('\n')).toHaveLength(1);
    expect(out.length).toBeLessThan(500);
  });

  it.each([[[]], [['--rfc']], [['--rfc', '12', 'extra']], [['--rfc', '12', '--nope']]])('is a usage error for %j', async (argv) => {
    const shop = await openedShop();
    expect(await asLeader(shop, ['status', ...argv])).toEqual({ code: 2, out: 'Usage: loop worker status --rfc <N> [--json]' });
  });
});
