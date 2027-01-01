import { beforeAll, describe, it, expect } from 'vitest';
import { appendFileSync, realpathSync } from 'node:fs';
import { RFC, SLOW, ledgerFile, textOf, warm } from './ledger-support.mjs';
import { SESSION, asLeader, later, listing, openedShop } from './worker-answer-support.mjs';
import { callLoop } from './support.mjs';
import { open, workerEvents } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const ASK = ['ask', 'd1', '--rfc', String(RFC)];
const SILENT = { status: 'running', activity: 'waiting' };

async function silentShop() {
  const shop = await openedShop();
  listing(shop, SILENT);
  return shop;
}

describe('loop worker ask', () => {
  it('records that it asked once, and gives the session and the one message to send it', async () => {
    const shop = await silentShop();
    const { code, out } = await asLeader(shop, ASK, { now: later(5) });
    expect(code).toBe(0);
    expect(out).toContain(`d1 asked. Send this to session ${SESSION} with your message tool`);
    expect(out).toContain('node .loopwright/loop/cli.mjs worker return d1 --input -');
    expect(workerEvents(shop).at(-1)).toMatchObject({ state: 'asked', session: SESSION, cwd: realpathSync(shop.wt) });
    expect((await callLoop(['status', '--rfc', String(RFC)], { root: shop.wt, home: shop.home })).out).toContain(`session ${SESSION} was asked once for its answer`);
  });

  it('refuses a second ask, and records nothing', async () => {
    const shop = await silentShop();
    await asLeader(shop, ASK, { now: later(5) });
    const before = textOf(shop.root);
    const { code, out } = await asLeader(shop, ASK, { now: later(9) });
    expect(code).toBe(1);
    expect(out).toContain('d1 was asked once already');
    expect(out).toContain('worker end d1');
    expect(textOf(shop.root)).toBe(before);
  });

  it.each([
    ['working', { status: 'running', activity: 'working' }, 'd1 is working'],
    ['waiting for an approval', { status: 'running', activity: 'waiting-approval' }, 'd1 is needs-person'],
    ['gone', { status: 'exited', activity: 'exited' }, 'd1 is ended'],
  ])('refuses a worker that is %s, and records nothing', async (_name, row, said) => {
    const shop = await openedShop();
    listing(shop, row);
    const before = textOf(shop.root);
    const { code, out } = await asLeader(shop, ASK, { now: later(5) });
    expect(code).toBe(1);
    expect(out).toContain(said);
    expect(textOf(shop.root)).toBe(before);
  });
});

describe('loop worker ask (2)', () => {
  it('refuses when the list cannot be read, and records nothing', async () => {
    const shop = await silentShop();
    shop.fake.set({ listExit: 1 });
    const before = textOf(shop.root);
    expect((await asLeader(shop, ASK, { now: later(5) })).out).toContain('d1 is unknown');
    expect(textOf(shop.root)).toBe(before);
  });

  it('is still the same session for loop worker open, which opens nothing', async () => {
    const shop = await silentShop();
    await asLeader(shop, ASK, { now: later(5) });
    expect(await open(shop)).toEqual({ code: 0, out: `d1 opened as session ${SESSION}` });
    expect(shop.fake.calls().filter(({ args }) => args[1] === 'claude')).toHaveLength(1);
  });

  it('shows a session id that is not text as one line', async () => {
    const shop = await silentShop();
    appendFileSync(ledgerFile(shop.root), `${JSON.stringify({ type: 'worker', at: later(1).toISOString(), dispatch: 'd1', state: 'opened', cwd: shop.wt, session: 'x\nINJECTED' })}\n`);
    const { out } = await asLeader(shop, ASK, { now: later(5) });
    expect(out.split('\n').some((line) => line.startsWith('INJECTED'))).toBe(false);
  });

  it('is a usage error with no dispatch or no rfc', async () => {
    const shop = await openedShop();
    expect((await asLeader(shop, ['ask', '--rfc', '12'])).code).toBe(2);
    expect(await asLeader(shop, ['ask', 'd1'])).toEqual({ code: 2, out: 'Usage: loop worker ask <dispatch> --rfc <N>' });
  });
});
