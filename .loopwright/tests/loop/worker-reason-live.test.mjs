import { beforeAll, describe, it, expect } from 'vitest';
import { RFC, SLOW, coderBrief, dispatchOf, eventsOf, warm } from './ledger-support.mjs';
import { END, EXITED } from './worker-end-support.mjs';
import { asLeader, later, listing, openedShop } from './worker-answer-support.mjs';
import { open, openingWithNoRow, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const again = (shop) => dispatchOf(shop.root, coderBrief(1), '--reason', 'its agent is gone');
const REFUSED = /worker d1 is still live \((opened|asked)\).*wait for it, or end it first with loop worker end d1 --rfc 12/;
const OPENING = /worker d1 is still live \(opening\).*open it again with loop worker open d1 --rfc 12 \(it looks for its session first\)/;

describe('ledger dispatch --reason, while the worker of the dispatch it replaces is live', () => {
  it('is refused for a worker that is opening, and nothing is written', async () => {
    const shop = await workerShop();
    await openingWithNoRow(shop);
    const before = eventsOf(shop.root).length;
    const { code, out } = await again(shop);
    expect(code).toBe(1);
    expect(out).toMatch(OPENING);
    expect(out).not.toContain('worker end');
    expect(eventsOf(shop.root)).toHaveLength(before);
  });

  it('is allowed for a dispatch that waits for room, which has no session to wait for', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'memory_budget' });
    await open(shop);
    expect((await again(shop)).code).toBe(0);
  });

  it('is refused for a worker that is opened', async () => {
    const { out, code } = await again(await openedShop());
    expect(code).toBe(1);
    expect(out).toMatch(REFUSED);
  });

  it('is refused for a worker that was asked', async () => {
    const shop = await openedShop();
    listing(shop, { status: 'running', activity: 'waiting' });
    await asLeader(shop, ['ask', 'd1', '--rfc', String(RFC)], { now: later(2) });
    expect((await again(shop)).out).toMatch(REFUSED);
  });

  it('is allowed once the worker was ended', async () => {
    const shop = await openedShop();
    listing(shop, EXITED);
    await asLeader(shop, END);
    expect((await again(shop)).code).toBe(0);
  });

  it('is allowed when no worker was ever opened for it', async () => {
    const shop = await workerShop();
    expect((await again(shop)).code).toBe(0);
  });
});
