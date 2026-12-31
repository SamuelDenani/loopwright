/** What the tests of the persona gaps share: a ledger with reviews that named gaps, commits at chosen dates, and the lines of the audit that are gaps. */
import { afterEach, beforeEach } from 'vitest';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './support.mjs';
import { onboarded } from './brief-support.mjs';
import { events, merged, taskOf } from './audit-rfc-support.mjs';
import { DONE, T, back, coder, reviewer } from './ledger-written.mjs';
import { lines } from './audit-support.mjs';

export const answer = (personaGaps, extra = {}) => ({ ...DONE, verdict: 'approved', findings: [], criteria: [{ id: 'A1', met: true, ran: 'r', showed: 's' }, { id: 'A2', met: true, ran: 'r', showed: 's' }], personaGaps, ...extra });
// What was committed before a review came back, and a commit between the first review and the second.
export const BEFORE = '2025-12-31T12:00:00Z';
export const REFRESH = '2026-01-01T04:30:00Z';
export const BUILDER = '.loopwright/personas/checkout/builder.md';
export const OTHER = { area: 'checkout', what: 'It does not name the fee file.' };
export const dated = (when, work) => {
  process.env.GIT_COMMITTER_DATE = when;
  process.env.GIT_AUTHOR_DATE = when;
  return work();
};
/** Every commit of a test is dated before the reviews, unless it says otherwise. */
export function datedBefore() {
  beforeEach(() => dated(BEFORE, () => undefined));
  afterEach(() => {
    delete process.env.GIT_COMMITTER_DATE;
    delete process.env.GIT_AUTHOR_DATE;
  });
}
/** What `refresh` and a commit leave: a persona that says more, committed at `when`. */
export const refreshed = (root, when = REFRESH) => {
  appendFileSync(join(root, BUILDER), '\nA total is in cents.\n');
  dated(when, () => {
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'refresh checkout');
  });
};
export const gapLines = (result) => lines(result).filter((line) => line.includes('persona-gap'));

export const CENTS = { area: 'checkout', what: 'It does not say that a total is in cents.' };

/** Task 61 merged, with reviews that sent these answers. */
export async function reviewed(...answers) {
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

