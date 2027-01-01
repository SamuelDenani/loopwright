import { beforeAll, describe, it, expect } from 'vitest';
import { CODER_DONE, RFC, SLOW, returns, warm } from './ledger-support.mjs';
import { callLoop } from './support.mjs';
import { OUTCOMES, giveBack, openedShop, recordReturn } from './worker-answer-support.mjs';
import { workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

describe('ledger return of a dispatch that has a live worker', () => {
  it('ends with the line that closes the worker, to run next, and the line works from the folder it names', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    const { code, out } = await recordReturn(shop);
    expect(code).toBe(0);
    expect(out).toContain(`NOTE return: d1 still has a session: close it, which takes its settings file out and asks it to retire: cd ${shop.wt} && node .loopwright/loop/cli.mjs worker close d1 --rfc ${RFC}`);
    expect(out.trimEnd().split('\n').at(-1)).toMatch(/worker close d1 --rfc \d+$/);
    expect((await callLoop(['worker', 'close', 'd1', '--rfc', String(RFC)], { root: shop.wt, home: shop.home, env: shop.env })).code).toBe(0);
  });

  it('says nothing of a worker for a dispatch that has none', async () => {
    const shop = await workerShop();
    const { code, out } = await returns(shop.root, 'd1', CODER_DONE);
    expect(code).toBe(0);
    expect(out).not.toContain('worker close');
  });
});
