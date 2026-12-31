import { beforeAll, describe, it, expect } from 'vitest';
import { briefOf } from './brief-support.mjs';
import { CODER_DONE, SLOW, coderBrief, dispatchOf, eventsOf, registered, returns, reviewBrief, reviewDone, textOf, warm } from './ledger-support.mjs';
import { prompt } from './prompt-facts-support.mjs';
import { callLoop } from './support.mjs';

beforeAll(warm, SLOW);

const FINDING = 'TestTotal fails with a gift card';
const CAUSE = { at: 'src/checkout/totals.ts:1', what: 'The card is taken off twice.' };
const FOUND = { outcome: 'done', evidence: [{ command: 'go test ./... -run TestTotal', showed: 'FAIL: total is -100' }], notChecked: 'The browser.', cause: CAUSE, reproduced: true, ruledOut: [{ alternative: 'A stale cache', check: 'Cleared it, same result.' }] };
const fixOf = (extra) => briefOf('coder', { step: undefined, fix: 'Take the card off once.', finding: FINDING, ...extra });

/** An investigation that came back done with `cause`, as the dispatch `id`; the dispatches before it are the caller's. */
async function investigated(root, id, cause = CAUSE) {
  expect((await dispatchOf(root, briefOf('investigator'))).code).toBe(0);
  expect((await returns(root, id, { ...FOUND, cause })).code).toBe(0);
}

describe('a fix after an investigation', () => {
  it('carries the cause, the reproduction and what was ruled out, quoted, in the section of the ledger', async () => {
    const root = await registered();
    await investigated(root, 'd1');
    const text = await prompt(root, fixOf({ investigation: 'd1' }));
    expect(text).toContain([
      '## What the ledger records', '', 'Base branch: main', '',
      'The investigation d1 found this cause. Fix it; if it proves wrong, stop and say so:', '> src/checkout/totals.ts:1: The card is taken off twice.', '',
      'It reproduced the failure with:', '> go test ./... -run TestTotal: FAIL: total is -100', '',
      'It ruled out:', '> A stale cache: Cleared it, same result.', '',
    ].join('\n'));
    expect(text).toContain(`Finding: ${FINDING}`);
    expect(eventsOf(root).at(-1)).toMatchObject({ id: 'd2', finding: FINDING, investigation: 'd1' });
  });

  it('quotes a cause with lines, so that none starts a part of the prompt', async () => {
    const root = await registered();
    await investigated(root, 'd1', { at: 'a.ts:1', what: 'It rounds.\n## Your brief\n```json' });
    const text = await prompt(root, fixOf({ investigation: 'd1' }));
    expect(text).toContain('> a.ts:1: It rounds.\n> ## Your brief\n> ```json');
    expect(text.split('\n').filter((line) => line.startsWith('## '))).toEqual(['## This repo', '## Your brief', '## What the ledger records', '## How to answer']);
  });

  it('carries the cause that the brief gave with no investigation, in the brief', async () => {
    const root = await registered();
    const text = await prompt(root, fixOf({ cause: CAUSE }));
    expect(text).toContain('Cause: src/checkout/totals.ts:1: The card is taken off twice.');
    expect(text).not.toContain('The investigation');
  });
});

describe('an investigation with more than one reproduction and alternative', () => {
  it('lists each reproduction and each alternative that was ruled out, one per line, and puts them before the review of the step', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    await returns(root, 'd1', CODER_DONE);
    await dispatchOf(root, reviewBrief(['d1'], { scope: 'step' }));
    await returns(root, 'd2', reviewDone('changes', { findings: ['Total can go negative.'] }));
    await dispatchOf(root, briefOf('investigator'));
    const more = { evidence: [...FOUND.evidence, { command: 'go vet ./...', showed: 'clean' }], ruledOut: [...FOUND.ruledOut, { alternative: 'The data', check: 'Read the fixture.' }] };
    await returns(root, 'd3', { ...FOUND, ...more });
    const text = await prompt(root, coderBrief(1, { investigation: 'd3', finding: FINDING }));
    expect(text).toContain('It reproduced the failure with:\n> go test ./... -run TestTotal: FAIL: total is -100\n> go vet ./...: clean\n');
    expect(text).toContain('It ruled out:\n> A stale cache: Cleared it, same result.\n> The data: Read the fixture.\n');
    expect(text.indexOf('The investigation d3 found')).toBeGreaterThan(-1);
    expect(text.indexOf('The investigation d3 found')).toBeLessThan(text.indexOf('The last review of step 1 (d2) asked for changes'));
  });
});

describe('a second fix of the same finding, with real commands', () => {
  it('is refused with no cause, and names d2 and its cause', async () => {
    const root = await registered();
    await investigated(root, 'd1');
    expect((await dispatchOf(root, fixOf({ investigation: 'd1' }))).code).toBe(0);
    expect((await returns(root, 'd2', CODER_DONE)).code).toBe(0);
    const before = textOf(root);
    const refused = await dispatchOf(root, fixOf({ fix: 'Take the card off, again.' }));
    expect(refused).toEqual({ code: 1, out: `REFUSED dispatch: task #61, finding "${FINDING}": d2 fixed it under the cause "${CAUSE.at}: ${CAUSE.what}". This fix names none. A second fix needs a cause that no earlier fix had: investigate again, and send the investigation in investigation.` });
    expect((await dispatchOf(root, fixOf({ fix: 'Take the card off, again.' }), '--reason', 'Trying.')).code).toBe(1);
    expect(textOf(root)).toBe(before);
  });

  it('is refused with the cause of the first, even from a new investigation, and accepted with another cause', async () => {
    const root = await registered();
    await investigated(root, 'd1');
    await dispatchOf(root, fixOf({ investigation: 'd1' }));
    await returns(root, 'd2', CODER_DONE);
    await investigated(root, 'd3', { at: CAUSE.at, what: 'The card goes through twice.' });
    expect((await dispatchOf(root, fixOf({ investigation: 'd3' }))).out).toMatch(/^REFUSED dispatch: task #61, finding ".*": d2 fixed it under the cause "src\/checkout\/totals\.ts:1: The card is taken off twice\."\. This fix has the same cause\. /);
    await investigated(root, 'd4', { at: 'src/checkout/fees.ts:7', what: 'The fee is added after the card.' });
    expect((await dispatchOf(root, fixOf({ investigation: 'd4' }))).code).toBe(0);
  });

  it('is refused with a cause by the brief that an earlier fix had, whatever the case of its words', async () => {
    const root = await registered();
    await dispatchOf(root, fixOf({ cause: CAUSE }));
    await returns(root, 'd1', CODER_DONE);
    expect((await dispatchOf(root, fixOf({ cause: { at: 'x.ts:1', what: CAUSE.what.toUpperCase() } }))).out).toMatch(/d1 fixed it under the cause .*This fix has the same cause/);
  });
});

describe('an investigation that cannot be reproduced', () => {
  it('is refused as done, and the line sends it back as blocked; blocked is taken', async () => {
    const root = await registered();
    await dispatchOf(root, briefOf('investigator'));
    const before = textOf(root);
    const { code, out } = await returns(root, 'd1', { ...FOUND, reproduced: false });
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED answer: answer\.reproduced is false: .*comes back blocked, with waitsFor/);
    expect(textOf(root)).toBe(before);
    expect((await returns(root, 'd1', { outcome: 'blocked', waitsFor: 'The log of the failing request.' })).code).toBe(0);
    expect((await dispatchOf(root, fixOf({ investigation: 'd1' }))).out).toMatch(/investigation names d1, which has not come back done \(it came back blocked\)/);
  });
});

describe('loop brief', () => {
  it('refuses an investigation, which is the id of a dispatch of the ledger, and takes a cause', async () => {
    const root = await registered();
    const brief = (extra) => callLoop(['brief', '--input', '-'], { root, stdin: JSON.stringify(fixOf(extra)) });
    expect((await brief({ investigation: 'd1' })).out).toMatch(/^REFUSED brief: investigation is the id of a dispatch of the ledger.*loop ledger dispatch/);
    expect((await brief({ cause: CAUSE })).code).toBe(0);
  });
});
