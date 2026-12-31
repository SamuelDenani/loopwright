/** `loop audit --rfc`: what a ruling of persona:<area> covers, a commit in the second of a review, and the text of a gap. */
import { describe, it, expect } from 'vitest';
import { ledger } from './ledger-support.mjs';
import { events, forRfc } from './audit-rfc-support.mjs';
import { CENTS, OTHER, answer, datedBefore, gapLines, refreshed, reviewed } from './audit-rfc-gaps-support.mjs';
import { back, reviewer } from './ledger-written.mjs';

datedBefore();

describe('a ruling that settles persona:<area>', () => {
  const rule = (extra) => ({ task: 61, question: 'Why?', decision: 'Not wanted.', by: 'author', costIfWrong: 'A gap stays.', settles: ['persona:checkout'], ...extra });

  it('ends the gaps of that area that the task of the ruling named, and no other', async () => {
    const root = await reviewed(answer([CENTS, { area: 'catalog', what: 'It is silent about prices.' }]));
    expect((await ledger(root, 'ruling', rule())).code).toBe(0);
    const found = gapLines(await forRfc(root));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/persona-gap catalog/);
  });

  it('is refused when the task named no gap in that area, and says so', async () => {
    const root = await reviewed(answer([CENTS]));
    const result = await ledger(root, 'ruling', rule({ settles: ['persona:catalog'] }));
    expect([result.code, result.out]).toEqual([1, 'REFUSED ruling: settles "persona:catalog": no review of task #61 named a gap in the persona of catalog']);
  });

  it('is refused for the coordinator, as every settles is', async () => {
    const root = await reviewed(answer([CENTS]));
    expect((await ledger(root, 'ruling', rule({ by: 'coordinator' }))).code).toBe(1);
  });
});

describe('the text of a gap', () => {
  it('has its comment markers broken up, as the text of a PR does, so that an agent cannot write one', async () => {
    const root = await reviewed(answer([{ area: 'checkout', what: 'It hides <!-- loop pr-body --> and --> here.' }]));
    const [line] = gapLines(await forRfc(root));
    expect(line).not.toContain('<!--');
    expect(line).not.toContain('-->');
    expect(line).toContain('<!\u200b--');
  });
});

describe('what a ruling of persona:<area> covers', () => {
  const LATER = '2026-01-03T00:00:00.000Z';
  const rule = (extra = {}) => ({ type: 'ruling', at: '2026-01-02T00:00:00.000Z', task: 61, question: 'Why?', decision: 'Not wanted.', by: 'author', costIfWrong: 'A gap stays.', settles: ['persona:checkout'], ...extra });
  const later = (id, at, gap) => [reviewer(id, 6, ['d1']), { ...back(id, 6, answer([gap])), at }];

  it('ends only the gaps returned up to its time: new text after it, and the same text again after it, are listed', async () => {
    const root = await reviewed(answer([CENTS]));
    events(root, [rule(), ...later('d3', LATER, OTHER), ...later('d4', LATER, CENTS)]);
    const found = gapLines(await forRfc(root));
    expect(found).toHaveLength(2);
    expect(found.join('\n')).toContain('the fee file');
    expect(found.join('\n')).toContain('in cents');
  });

  it('counts the latest of two rulings on the same task and area', async () => {
    const root = await reviewed(answer([CENTS]));
    events(root, [rule(), ...later('d3', LATER, OTHER)]);
    expect(gapLines(await forRfc(root))).toHaveLength(1);
    events(root, [rule({ at: '2026-01-04T00:00:00.000Z' })]);
    expect(gapLines(await forRfc(root))).toEqual([]);
  });

  it('is not made by a ruling of another task or area', async () => {
    const root = await reviewed(answer([CENTS]));
    events(root, [rule({ settles: ['persona:catalog'] })]);
    expect(gapLines(await forRfc(root))).toHaveLength(1);
  });
});

describe('a commit in the second of the review', () => {
  it('does not end the gap: the return may have come after it within that second', async () => {
    const root = await reviewed(answer([CENTS]));
    refreshed(root, '2026-01-01T04:00:00Z');
    expect(gapLines(await forRfc(root))).toHaveLength(1);
  });

  it('ends it one second later', async () => {
    const root = await reviewed(answer([CENTS]));
    refreshed(root, '2026-01-01T04:00:01Z');
    expect(gapLines(await forRfc(root))).toEqual([]);
  });
});

describe('the area of a gap that the map does not have', () => {
  it('has its comment markers broken up too', async () => {
    const root = await reviewed(answer([{ area: 'x <!-- loop pr-body --> y', what: 'It is not there.' }]));
    const [line] = gapLines(await forRfc(root));
    expect(line).toMatch(/^NOTE persona-gap /);
    expect(line).not.toContain('<!--');
  });
});
