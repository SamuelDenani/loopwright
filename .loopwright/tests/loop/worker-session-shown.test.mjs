import { beforeAll, describe, it, expect } from 'vitest';
import { appendFileSync } from 'node:fs';
import { RFC, SLOW, ledgerFile, warm } from './ledger-support.mjs';
import { callLoop } from './support.mjs';
import { openedShop } from './worker-answer-support.mjs';
import { open } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

// A session id from an old ledger line, or from a hand that wrote one: it is data, so no line of ours may carry it raw.
const HOSTILE = `x\nINJECTED ${'y'.repeat(300)}\u001b[31m`;
const lineWith = (shop, state, more = {}) => appendFileSync(ledgerFile(shop.root), `${JSON.stringify({ type: 'worker', at: '2026-01-02T03:04:06.000Z', dispatch: 'd1', state, cwd: shop.wt, session: HOSTILE, ...more })}\n`);
const oneLineEach = (out) => out.split('\n').every((line) => !line.startsWith('INJECTED') && line.length < 400 && !line.includes('\u001b'));

describe('a session id that is not text, in every line of ours that shows one', () => {
  it.each(['opened', 'asked'])('is shown safely by loop status when the worker is %s', async (state) => {
    const shop = await openedShop();
    lineWith(shop, state);
    const { out } = await callLoop(['status', '--rfc', String(RFC)], { root: shop.wt, home: shop.home });
    expect(out).toContain('session x');
    expect(oneLineEach(out)).toBe(true);
  });

  it('is shown safely by worker open run again', async () => {
    const shop = await openedShop();
    lineWith(shop, 'opened');
    const { code, out } = await open(shop);
    expect(code).toBe(0);
    expect(out.split('\n')).toHaveLength(1);
    expect(oneLineEach(out)).toBe(true);
  });

  it('is shown safely by the reason that a worker could not start, from an old ledger line', async () => {
    const shop = await openedShop();
    lineWith(shop, 'failed', { session: undefined, why: HOSTILE });
    const { out } = await callLoop(['status', '--rfc', String(RFC)], { root: shop.wt, home: shop.home });
    expect(oneLineEach(out)).toBe(true);
  });
});
