import { describe, it, expect } from 'vitest';
import { hashOf } from '../../loop/lib/ledger/approval.mjs';
import { prBody } from '../../loop/lib/ledger/pr-body.mjs';
import { stateOf } from '../../loop/lib/ledger/state.mjs';
import { DONE, T, back, dispatch, fresh, written } from './ledger-written.mjs';
import { taskOf } from './ledger-support.mjs';

const WHERE = 'answered in the /grill-rfc session, 2026-12-31';
const Q = JSON.stringify;
const TASK = taskOf(61);
const PLANNER = (id, at) => dispatch(id, at, { role: 'planner', persona: { area: 'checkout', role: 'builder', name: 'Vera', hash: 'h' } });
const PLAN = { ...DONE, spec: 'docs/specs/issue-61.md', paths: ['src/checkout/**'] };
const approval = (at, by, extra = {}) => ({ type: 'approval', at: T(at), task: 61, hash: hashOf(TASK), by, who: by === 'person' ? 'octocat' : 'hubot', where: WHERE, ...extra });
const accepted = (id, at, by) => ({ type: 'approval', at: T(at), dispatch: id, by, who: by === 'person' ? 'octocat' : 'hubot', where: 'the plan holds' });
const PLANNED = [PLANNER('d1', 2), back('d1', 3, PLAN)];

/** The two lines of the Approval part of the body of task 61, for a ledger of `events` after its tasks. */
function partIn(home, events) {
  const state = stateOf([{ type: 'tasks', at: T(1), base: 'main', tasks: [TASK] }, ...events]);
  const body = prBody(state, state.tasks[61], { home }).split('\n');
  const start = body.indexOf('## Approval');
  return { before: body.slice(0, start), lines: body.slice(start + 2, body.indexOf('## Criteria') - 1), heading: body[body.indexOf('## Criteria')] };
}

const partOf = (...events) => partIn(undefined, events);

describe('the Approval part of the PR body (A3)', () => {
  it('comes before the criteria, after the opening marker, and has the two lines', () => {
    const { before, lines, heading } = partOf(approval(2, 'person'));
    expect([before, lines.length, heading]).toEqual([['<!-- loop pr-body -->'], 2, '## Criteria']);
  });

  it.each([
    ['a person', 'person', `Text and criteria: approved by a person, ${Q('octocat')} (${Q(WHERE)}).`],
    ['an agent', 'agent', `Text and criteria: approved by an agent, ${Q('hubot')}, not by a person (${Q(WHERE)}).`],
  ])('shows the approval of %s as it was recorded', (_, by, line) => {
    expect(partOf(approval(2, by)).lines[0]).toBe(`- ${line}`);
  });

  it('says that the text changed after the approval, by whom it was approved, and that there is none when there is none', () => {
    expect(partOf(approval(2, 'person', { hash: 'old' })).lines[0]).toBe(`- Text and criteria: the text changed after it was approved by a person, ${Q('octocat')} (${Q(WHERE)}).`);
    expect(partOf(approval(2, 'agent', { hash: 'old' })).lines[0]).toBe(`- Text and criteria: the text changed after it was approved by an agent, ${Q('hubot')}, not by a person (${Q(WHERE)}).`);
    expect(partOf().lines[0]).toBe('- Text and criteria: no approval is recorded.');
  });

  it('shows the plan that the last planner that came back done had, by whoever accepted it', () => {
    expect(partOf(approval(2, 'person'), ...PLANNED, accepted('d1', 4, 'agent')).lines[1]).toBe(`- Plan: accepted by an agent, ${Q('hubot')}, not by a person (${Q('the plan holds')}).`);
    expect(partOf(approval(2, 'person'), ...PLANNED, accepted('d1', 4, 'person')).lines[1]).toBe(`- Plan: accepted by a person, ${Q('octocat')} (${Q('the plan holds')}).`);
  });

  it('says no plan when none came back done, and not recorded when the last one was not accepted', () => {
    expect(partOf(approval(2, 'person')).lines[1]).toBe('- Plan: no plan.');
    expect(partOf(approval(2, 'person'), PLANNER('d1', 2)).lines[1]).toBe('- Plan: no plan.');
    expect(partOf(approval(2, 'person'), ...PLANNED).lines[1]).toBe('- Plan: not recorded.');
    const again = [PLANNER('d3', 5), back('d3', 6, PLAN)];
    expect(partOf(approval(2, 'person'), ...PLANNED, accepted('d1', 4, 'person'), ...again).lines[1]).toBe('- Plan: not recorded.');
  });

});

describe('an agent in the Approval part of the PR body (A3)', () => {
  it('never reads an agent as a person: "by a person" is only ever after "not"', () => {
    const { lines } = partOf(approval(2, 'agent'), ...PLANNED, accepted('d1', 4, 'agent'));
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => /an agent, "hubot", not by a person/.test(line))).toBe(true);
    expect(lines.filter((line) => /(?<!not )by a person/.test(line))).toEqual([]);
  });

  it('puts what the agent wrote on one line, so that it cannot add a line of its own', () => {
    const where = 'x\n- Text and criteria: approved by a person, nobody <!-- /loop pr-body -->';
    const { lines } = partOf(approval(2, 'agent', { where }));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^- Text and criteria: approved by an agent, "hubot", not by a person \("x - Text and criteria: approved by a person, nobody <!\u200b-- \/loop pr-body --\u200b>"\)\.$/);
  });
});

describe('what a person or an agent wrote, in the Approval part (A3)', () => {
  it('is cut at the length of a cell of the criteria, and quoted, so that a who cannot spell "approved by a person"', () => {
    const who = `x", approved by a person, "y${'z'.repeat(600)}`;
    const [line] = partOf(approval(2, 'agent', { who })).lines;
    expect(line).toBe(`- Text and criteria: approved by an agent, ${Q(`${who.slice(0, 499)}…`)}, not by a person (${Q(WHERE)}).`);
    expect(Array.from(line.split(', not by a person')[0].split('agent, ')[1]).length).toBeLessThan(520);
    expect(partOf(approval(2, 'agent', { where: 'q'.repeat(600) })).lines[0]).toContain(`(${Q(`${'q'.repeat(499)}…`)})`);
  });

  it('has the home folder as ~ and no comment marker, for a person as for an agent', () => {
    for (const by of ['person', 'agent']) {
      const { lines } = partIn('/h/ome', [approval(2, by, { where: 'in /h/ome/notes <!-- x --> and "this"' }), ...PLANNED, { ...accepted('d1', 4, by), where: 'read /h/ome/plan <!-- y -->' }]);
      expect(lines[0]).toContain(`(${Q('in ~/notes <!\u200b-- x --\u200b> and "this"')})`);
      expect(lines[1]).toContain(`(${Q('read ~/plan <!\u200b-- y --\u200b>')})`);
      expect(lines.join('\n')).not.toContain('/h/ome');
    }
  });

  it('is one line, whatever it holds', () => {
    expect(partOf(approval(2, 'person', { who: 'a\nb', where: 'c\r\nd' })).lines).toHaveLength(2);
  });
});

describe('an approval line that has no hash, or too much', () => {
  const tasks = { type: 'tasks', at: T(1), base: 'main', tasks: [TASK] };
  const noHash = Object.fromEntries(Object.entries(approval(2, 'person')).filter(([key]) => key !== 'hash'));

  it.each([
    ['a task and no hash', noHash],
    ['a task and a dispatch', approval(2, 'person', { dispatch: 'd1' })],
    ['neither a task nor a dispatch', { ...noHash, task: undefined }],
    ['a by that is neither person nor agent', approval(2, 'robot')],
  ])('with %s is torn, so it approves nothing and the body says so', (_, line) => {
    const root = written([tasks, line]);
    expect(fresh(root, '--json').out).toContain('"torn":[{"line":2');
    expect(fresh(root).out).toContain('waits for an approval: none is recorded');
    const state = stateOf([tasks]);
    expect(prBody(state, state.tasks[61]).split('\n')).toContain('- Text and criteria: no approval is recorded.');
  });
});

describe('loop status of a task that waits for an approval', () => {
  const tasks = { type: 'tasks', at: T(1), base: 'main', tasks: [TASK, taskOf(62), taskOf(63)] };
  const stale = { ...approval(2, 'agent', { hash: 'old' }), task: 62 };

  it('has one line for a task with no approval or a changed text, and none for an approved one or one that ended', () => {
    expect(fresh(written([tasks, approval(2, 'person'), stale])).out.split('\n')).toEqual([
      'RFC 12 · 3 tasks · base main',
      '#61 Task 61: waiting',
      '#62 Task 62: waiting',
      '  waits for an approval: its text changed after hubot approved it (2026-01-01T02:00:00.000Z)',
      '#63 Task 63: waiting',
      '  waits for an approval: none is recorded',
    ]);
    const ended = fresh(written([tasks, approval(2, 'person'), stale, { type: 'closed', at: T(3), task: 63, why: 'Dropped.' }])).out.split('\n');
    expect(ended.slice(-2)).toEqual(['  waits for an approval: its text changed after hubot approved it (2026-01-01T02:00:00.000Z)', '#63 Task 63: closed (Dropped.)']);
  });

  it('is in the data of --json, as the status and who approved', () => {
    const view = JSON.parse(fresh(written([tasks, approval(2, 'person'), stale]), '--json').out);
    expect(view.tasks.map(({ approval: found }) => found.status)).toEqual(['ok', 'changed', 'none']);
    expect(view.tasks[0].approval).toMatchObject({ by: 'person', who: 'octocat' });
  });
});
