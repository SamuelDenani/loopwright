import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SLOW, reply, reviewDone, textOf, warm } from './ledger-support.mjs';
import { OUTCOMES, asWorker, giveBack, kept, openedShop, recordReturn } from './worker-answer-support.mjs';
import { runOf } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

describe('loop worker return (A1)', () => {
  it.each(Object.entries(OUTCOMES))('keeps an answer that is %s whole, writes nothing to the ledger, and the leader records the same file', async (outcome, answer) => {
    const shop = await openedShop();
    const before = textOf(shop.root);
    const { code, out } = await giveBack(shop, { ...answer, toldByPerson: 'Keep the cache.' });
    expect(code).toBe(0);
    expect(out).toContain('d1 answer kept');
    expect(kept(shop)).toBe(reply({ ...answer, toldByPerson: 'Keep the cache.' }));
    expect(textOf(shop.root)).toBe(before);
    const recorded = await recordReturn(shop);
    expect(recorded.out).toContain(`recorded return of d1: ${outcome}`);
    expect(recorded.out).toContain('NOTE return: d1 says the person told it, outside its brief: "Keep the cache."');
  });

  it('is told to the worker in the prompt, which says that a person who told it something has it written in the answer', async () => {
    const shop = await openedShop();
    expect(readFileSync(join(runOf(shop), 'prompt.md'), 'utf8')).toContain('put it in your answer as "toldByPerson"');
  });

  it('refuses a bad answer with every reason, and leaves no file, not even a half one', async () => {
    const shop = await openedShop();
    const { code, out } = await giveBack(shop, reply({ outcome: 'done', evidence: [] }));
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED answer: /m);
    expect(kept(shop)).toBeNull();
    expect(readdirSync(runOf(shop)).sort()).toEqual(['dispatch.json', 'prompt.md']);
  });

  it('refuses a verdict for a coder in words that say whose it is', async () => {
    const shop = await openedShop();
    const { out } = await giveBack(shop, reply(reviewDone()));
    expect(out).toContain('a verdict is not the answer of a coder');
  });

  it('refuses a second answer, and the first one stays', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    const { code, out } = await giveBack(shop, OUTCOMES.blocked);
    expect(code).toBe(1);
    expect(out).toContain('d1 already has an answer');
    expect(kept(shop)).toBe(reply(OUTCOMES.done));
  });
});

describe('loop worker return (A1) (2)', () => {
  it('keeps one of two that come at the same moment', async () => {
    const shop = await openedShop();
    const both = await Promise.all([giveBack(shop, OUTCOMES.done), giveBack(shop, OUTCOMES.blocked)]);
    expect(both.map(({ code }) => code).sort()).toEqual([0, 1]);
    expect([reply(OUTCOMES.done), reply(OUTCOMES.blocked)]).toContain(kept(shop));
  });

  it('refuses a dispatch that already came back, and does not touch the ledger', async () => {
    const shop = await openedShop();
    await giveBack(shop, OUTCOMES.done);
    await recordReturn(shop);
    const before = textOf(shop.root);
    const { out } = await asWorker(shop, ['return', 'd1', '--input', '-'], reply(OUTCOMES.done));
    expect(out).toContain('d1 already');
    expect(textOf(shop.root)).toBe(before);
  });

  it.each([
    ['a dispatch that was never opened here', 'd2'],
    ['a name that is not a dispatch', '../d1'],
  ])('refuses %s, and keeps no file', async (_name, id) => {
    const shop = await openedShop();
    const { code, out } = await giveBack(shop, OUTCOMES.done, id);
    expect(code).toBeGreaterThan(0);
    expect(out).toMatch(/dispatch\.json|Usage: loop worker return/);
    expect(kept(shop, id)).toBeNull();
  });

  it('says how to use it when the arguments are wrong', async () => {
    const shop = await openedShop();
    expect(await asWorker(shop, ['return', 'd1'])).toEqual({ code: 2, out: 'Usage: loop worker return <dispatch> --input <file|->' });
  });
});
