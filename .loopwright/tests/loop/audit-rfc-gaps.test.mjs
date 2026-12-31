/** `loop audit --rfc`: the persona gaps that reviews named, and when a gap is over. */
import { describe, it, expect } from 'vitest';
import { appendFileSync, cpSync, mkdtempSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { RFC } from './ledger-support.mjs';
import { forRfc } from './audit-rfc-support.mjs';
import { BUILDER, CENTS, OTHER, REFRESH, answer, datedBefore, dated, gapLines, refreshed, reviewed } from './audit-rfc-gaps-support.mjs';
import { git } from './support.mjs';
import { lines } from './audit-support.mjs';

datedBefore();

describe('the persona gaps of an RFC', () => {
  it('lists a gap with its area, its text and the review that found it, and the persona to refresh', async () => {
    const result = await forRfc(await reviewed(answer([CENTS])));
    expect(result.code).toBe(1);
    expect(lines(result)[0]).toMatch(/^STALE persona-gap checkout: the persona does not say: It does not say that a total is in cents \(found by the review d2 of #61\)\. Fix: loop onboard refresh checkout, and commit the personas; or /);
  });

  it('lists a gap of a review that asked for changes too, and each gap once however many reviews found it', async () => {
    const second = { area: 'checkout', what: 'It does not name the fee file.' };
    const result = await forRfc(await reviewed(answer([CENTS, second]), answer([CENTS], { verdict: 'changes', findings: ['x'] })));
    expect(lines(result).filter((line) => line.startsWith('STALE persona-gap'))).toHaveLength(2);
  });

  it('says nothing when no review named a gap, and stays clean', async () => {
    const result = await forRfc(await reviewed(answer(undefined), answer([])));
    expect(result.code).toBe(0);
    expect(lines(result).filter((line) => !line.startsWith('NOTE merge'))).toEqual(['Nothing is stale in the map or the personas.', expect.stringContaining('RFC 12 adds up')]);
  });

  it('only notes a gap of an area that the map does not have, with no refresh to offer', async () => {
    const result = await forRfc(await reviewed(answer([{ area: 'shipping', what: 'It is not there.' }])));
    expect(result.code).toBe(0);
    expect(lines(result).filter((line) => line.includes('persona-gap'))).toEqual(['NOTE persona-gap shipping: a review named a gap in the persona of an area that the map does not have (It is not there).']);
  });
});

describe('a gap that was dealt with', () => {
  it('is over when a persona of the area has a commit later than the review that named it', async () => {
    const root = await reviewed(answer([CENTS]));
    refreshed(root);
    const result = await forRfc(root);
    expect([result.code, gapLines(result)]).toEqual([0, []]);
  });

  it('is over for an edit by hand that was committed too, of the reviewer persona', async () => {
    const root = await reviewed(answer([CENTS]));
    appendFileSync(join(root, '.loopwright/personas/checkout/reviewer.md'), '\nA total is in cents.\n');
    dated(REFRESH, () => {
      git(root, 'add', '-A');
      git(root, 'commit', '-q', '-m', 'by hand');
    });
    expect(gapLines(await forRfc(root))).toEqual([]);
  });

  it('keeps the line when the persona changed here and is not committed, and says so', async () => {
    const root = await reviewed(answer([CENTS]));
    appendFileSync(join(root, BUILDER), '\nA total is in cents.\n');
    const result = await forRfc(root);
    expect(result.code).toBe(1);
    expect(gapLines(result)).toEqual([expect.stringMatching(/^STALE persona-gap checkout: .*\(found by the review d2 of #61\) \(changed here, not committed\)\./)]);
  });

  it('lists a second gap that a review named after the refresh, and not the first', async () => {
    const root = await reviewed(answer([CENTS]), answer([OTHER]));
    refreshed(root);
    const found = gapLines(await forRfc(root));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('the fee file');
  });

});

describe('a gap that a clone cannot date, and how it is told', () => {
  it('is told, as a note and not a problem, by a clone that cannot tell when the persona changed (a shallow one)', async () => {
    const root = await reviewed(answer([CENTS]));
    const clone = join(mkdtempSync(join(tmpdir(), 'lw-shallow-')), basename(root));
    git(tmpdir(), 'clone', '-q', '--depth', '1', `file://${root}`, clone);
    git(clone, 'remote', 'remove', 'origin');
    cpSync(join(root, '.home'), join(clone, '.home'), { recursive: true });
    const result = await forRfc(clone);
    expect(gapLines(result)).toEqual([expect.stringMatching(/^NOTE persona-gap checkout: .*shallow clone/)]);
  });

  it('says both ways out in its Fix: refresh and commit, or a ruling of the author with persona:<area>', async () => {
    const [line] = gapLines(await forRfc(await reviewed(answer([CENTS]))));
    expect(line).toContain('Fix: loop onboard refresh checkout, and commit the personas; or ');
    expect(line).toContain(`loop ledger ruling --rfc ${RFC} --input -`);
    expect(line).toContain('"by":"author"');
    expect(line).toContain('"settles":["persona:checkout"]');
  });
});
