/** `loop audit --rfc`: the persona gaps that reviews named, each one a persona to refresh. */
import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { appendFileSync, cpSync } from 'node:fs';
import { basename, join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { RFC, ledger } from './ledger-support.mjs';
import { git } from './support.mjs';
import { onboarded } from './brief-support.mjs';
import { events, forRfc, merged, taskOf } from './audit-rfc-support.mjs';
import { DONE, T, back, coder, reviewer } from './ledger-written.mjs';
import { lines } from './audit-support.mjs';

const answer = (personaGaps, extra = {}) => ({ ...DONE, verdict: 'approved', findings: [], criteria: [{ id: 'A1', met: true, ran: 'r', showed: 's' }, { id: 'A2', met: true, ran: 'r', showed: 's' }], personaGaps, ...extra });
// What was committed before a review came back, and a commit between the first review and the second.
const BEFORE = '2025-12-31T12:00:00Z';
const REFRESH = '2026-01-01T04:30:00Z';
const BUILDER = '.loopwright/personas/checkout/builder.md';
const OTHER = { area: 'checkout', what: 'It does not name the fee file.' };
const dated = (when, work) => {
  process.env.GIT_COMMITTER_DATE = when;
  process.env.GIT_AUTHOR_DATE = when;
  return work();
};
beforeEach(() => dated(BEFORE, () => undefined));
afterEach(() => {
  delete process.env.GIT_COMMITTER_DATE;
  delete process.env.GIT_AUTHOR_DATE;
});
/** What `refresh` and a commit leave: a persona that says more, committed at `when`. */
const refreshed = (root, when = REFRESH) => {
  appendFileSync(join(root, BUILDER), '\nA total is in cents.\n');
  dated(when, () => {
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'refresh checkout');
  });
};
const gapLines = (result) => lines(result).filter((line) => line.includes('persona-gap'));

const CENTS = { area: 'checkout', what: 'It does not say that a total is in cents.' };

/** Task 61 merged, with reviews that sent these answers. */
async function reviewed(...answers) {
  const root = await onboarded();
  const commit = merged(root, { 'src/checkout/ok.ts': 'export const ok = 1;\n' });
  events(root, [
    { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] },
    coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }),
    ...answers.flatMap((one, at) => [reviewer(`d${at + 2}`, 4 + at, ['d1']), back(`d${at + 2}`, 4 + at, one)]),
    { type: 'merged', at: T(9), task: 61, pr: 70, commit },
  ]);
  return root;
}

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
