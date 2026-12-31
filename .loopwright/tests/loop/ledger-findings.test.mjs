import { describe, it, expect } from 'vitest';
import { checkDispatch } from '../../loop/lib/ledger/check-dispatch.mjs';
import { stateOf } from '../../loop/lib/ledger/state.mjs';
import { LEDGER, T, approvals, back, coder, dispatch, fresh, written } from './ledger-written.mjs';
import { taskOf } from './ledger-support.mjs';

const tasks = { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] };
const A = 'src/pay.go: the card is taken off twice';
const B = 'TestTotal fails with a gift card';
const C = 'src/fees.go: the fee is added after the card';
const X = { at: 'src/pay.go:4', what: 'The card is taken off twice.' };
const Y = { at: 'src/fees.go:7', what: 'The fee is added after the card.' };
const fix = (id, at, extra) => ({ ...dispatch(id, at, { role: 'coder', fix: `Fix ${id}.`, finding: A }), ...extra });
const done = (id, at) => back(id, at, { outcome: 'done', evidence: [{ command: 'c', showed: 's' }], notChecked: 'n', commits: ['abc'] });
const whys = (events, event) => checkDispatch(stateOf([tasks, ...approvals(tasks), ...events]), event).map(({ what }) => what);

describe('a finding that is a list of lines', () => {
  const earlier = [fix('d1', 2, { finding: [A, B], cause: X }), done('d1', 3)];

  it('is judged line by line: a line that is new goes, and the lines that repeat are each refused with their earlier dispatch', () => {
    expect(whys(earlier, fix('d2', 4, { finding: [C], cause: X }))).toEqual([]);
    const refused = whys([...earlier, fix('d2', 4, { finding: C, cause: Y }), done('d2', 5)], fix('d3', 6, { finding: [A, C, B], cause: X }));
    expect(refused).toHaveLength(2);
    expect(refused[0]).toMatch(new RegExp(`finding "${A}": d1 fixed it under the cause "src/pay.go:4: The card is taken off twice\\."`));
    expect(refused[1]).toMatch(new RegExp(`finding "${B}": d1 fixed it`));
  });

  it('counts the cause of the earlier dispatch for each of its lines, and a new cause frees them all', () => {
    expect(whys(earlier, fix('d2', 4, { finding: [A, B], cause: Y }))).toEqual([]);
    expect(whys(earlier, fix('d2', 4, { finding: B, cause: X }))).toEqual([expect.stringContaining(`finding "${B}": d1 fixed it`)]);
  });

  it('names for each line the earlier dispatch that had it, whichever dispatch that is', () => {
    const events = [...earlier, fix('d2', 4, { finding: C, cause: Y }), done('d2', 5)];
    expect(whys(events, fix('d3', 6, { finding: [C, B], cause: Y }))).toEqual([expect.stringContaining(`finding "${C}": d2 fixed it`)]);
    expect(whys(events, fix('d3', 6, { finding: [C, B] }))).toEqual([expect.stringContaining(`finding "${C}": d2 fixed it`), expect.stringContaining(`finding "${B}": d1 fixed it`)]);
  });

  it('reads an old ledger: one string counts as one line, and none as no line', () => {
    expect(whys([fix('d1', 2, { cause: X }), done('d1', 3)], fix('d2', 4, { finding: [B, A], cause: X }))).toEqual([expect.stringContaining(`finding "${A}": d1 fixed it`)]);
    expect(whys([fix('d1', 2, { finding: undefined }), done('d1', 3)], fix('d2', 4, { finding: [A] }))).toEqual([]);
  });
});

describe('the same finding, by its words', () => {
  const earlier = (finding) => [fix('d1', 2, { finding, cause: X }), done('d1', 3)];

  it.each([
    ['another case', A.toUpperCase()],
    ['other spacing', `  ${A.replace(/ /g, '   ')}`],
    ['a full stop at the end', `${A}.`],
    ['a colon and a question mark at the end', `${A}: ?`],
    ['the letter é in two forms', 'src/café.go: it fails'],
  ])('is %s', (_, other) => {
    const first = other === 'src/café.go: it fails' ? 'src/cafe\u0301.go: it fails' : A;
    expect(whys(earlier(first), fix('d2', 4, { finding: other, cause: X }))).toEqual([expect.stringContaining('fixed it')]);
  });

  it('is not the same for two texts that only a person would call the same: they are shown, not guessed', () => {
    expect(whys(earlier(A), fix('d2', 4, { finding: 'src/pay.go: the card is deducted twice', cause: X }))).toEqual([]);
  });

  it('says is fixing, and not fixed, of a fix that is still out', () => {
    expect(whys([fix('d1', 2, { cause: X })], fix('d2', 4, { cause: X, fix: 'Other.' }))).toEqual([expect.stringContaining('d1 is fixing it under the cause')]);
  });
});

describe('what the refusal shows', () => {
  it('refuses the twin of an open fix as a twin, and not as a repeated cause, whether or not there is a reason', () => {
    const open = [fix('d1', 2, { cause: X, fix: 'Same.' })];
    const again = fix('d2', 4, { cause: X, fix: 'Same.' });
    expect(whys(open, again)).toEqual([expect.stringContaining('d1 is the same dispatch and has not come back')]);
    expect(whys(open, { ...again, reason: 'Gone.' })).toEqual([]);
  });

  it('names the latest earlier fix when this one names no cause, and the one with the same cause when it names one', () => {
    const events = [fix('d1', 2, { cause: X }), done('d1', 3), fix('d2', 4, { cause: Y }), done('d2', 5)];
    expect(whys(events, fix('d3', 6))).toEqual([expect.stringContaining('d2 fixed it under the cause "src/fees.go:7')]);
    expect(whys(events, fix('d3', 6, { cause: X }))).toEqual([expect.stringContaining('d1 fixed it under the cause "src/pay.go:4')]);
  });

  it('lets a second fix go with a cause when the first had none', () => {
    expect(whys([fix('d1', 2), done('d1', 3)], fix('d2', 4, { cause: X }))).toEqual([]);
  });
});

describe('loop status shows the findings that coders were sent to fix', () => {
  const events = [
    ...LEDGER.slice(0, 1),
    fix('d1', 2, { finding: [A, B], cause: X }), done('d1', 3),
    fix('d2', 4, { finding: `${A}.\n`, cause: undefined }),
    fix('d3', 5, { finding: C, cause: Y }), fix('d4', 6, { finding: C, cause: Y, replaces: 'd3' }),
    coder('d5', 7, 1),
  ];

  it('in json, per task: each finding once, with each dispatch that was sent for it and its cause or none', () => {
    const [task] = JSON.parse(fresh(written(events), '--json').out).tasks;
    expect(task.findings).toEqual([
      { line: A, dispatches: [{ dispatch: 'd1', outcome: 'done', cause: X }, { dispatch: 'd2', outcome: null, cause: null }] },
      { line: B, dispatches: [{ dispatch: 'd1', outcome: 'done', cause: X }] },
      { line: C, dispatches: [{ dispatch: 'd4', outcome: null, cause: Y }] },
    ]);
  });

  it('in words, one line each, with the line of a finding on one line', () => {
    const { out } = fresh(written(events));
    expect(out).toContain(`  finding "${A}": d1 done, cause "src/pay.go:4: The card is taken off twice."; d2 open, no cause`);
    expect(out).toContain(`  finding "${B}": d1 done, cause "src/pay.go:4: The card is taken off twice."`);
    expect(out).toContain(`  finding "${C}": d4 open, cause "src/fees.go:7: The fee is added after the card."`);
  });

  it('has none for a task whose coders were sent for steps with no finding', () => {
    const [first] = JSON.parse(fresh(written(LEDGER), '--json').out).tasks;
    expect(first.findings).toEqual([]);
    expect(fresh(written(LEDGER)).out).not.toContain('finding "');
  });
});
