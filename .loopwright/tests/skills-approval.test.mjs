/** Nothing is dispatched without a recorded approval: what the three skills say about who approves, and when. */
import { describe, it, expect } from 'vitest';
import { flat, read } from './skills-support.mjs';

const GRILL = '.claude/skills/grill-rfc/SKILL.md';
const EXECUTE = '.claude/skills/execute-issue/SKILL.md';
const BABYSIT = '.claude/skills/babysit-pr/SKILL.md';

describe('/grill-rfc, after the person approves the set and the tasks exist', () => {
  const text = flat(GRILL);

  it('registers the set with the text of each task, then records one approval each, with the words of the person', () => {
    expect(text).toMatch(/register the set as section 2 of `\/execute-issue` does, `text` included, with `node \.loopwright\/loop\/cli\.mjs ledger tasks --rfc <N> --input <file>`.*`node \.loopwright\/loop\/cli\.mjs ledger approval --rfc <N> --input <file>` with `\{ "task", "by", "who", "where" \}`/);
    expect(text).toMatch(/`by` is `person`, `who` their GitHub login, not their name.*`where` their own words of approval/);
  });

  it('records an approval that the person told an agent to give as the agent\'s, with that instruction, and not a mode that allows acting alone', () => {
    expect(text).toMatch(/told you to approve for them, `by` is `agent` and `where` quotes that instruction: a session that may act alone is not that instruction/);
  });

  it('comes after the tasks are created and the text of the RFC is written again', () => {
    expect(text.indexOf('ledger approval')).toBeGreaterThan(text.indexOf('The text is what `/execute-issue`'));
  });
});

describe('/execute-issue', () => {
  const text = flat(EXECUTE);

  it('registers every task that is not done at the start of each run, and takes its text from a command and never from the agent', () => {
    expect(text).toMatch(/At the start of each run, a resumed one too, and before `\/babysit-pr` dispatches anything on a task, register every task of `show` that is not done, with its `text`: the same text is a no-op/);
    expect(text).toMatch(/never type the `text` of a task: this line fills it from `text <ref>`/);
    expect(text).toMatch(/"labels": \[\], "criteria"/);
  });

  it('allows the one exception to a wave that asks nothing, and registers again after a ruling that changes a criterion', () => {
    expect(text).toMatch(/asking the person anything\. The approvals of section 2 are the one exception/);
    expect(text).toMatch(/A ruling that changes a criterion: register again, and record the approval with the words of whoever decided/);
  });

  it('shows the person the title and criteria of the tasks that wait for an approval once, before the first dispatch, and never records one that they did not give', () => {
    expect(text).toMatch(/Before the first dispatch, show the person, once, the title and criteria of every task that waits for an approval/);
    expect(text).toMatch(/Never record an approval that the person did not give/);
    expect(text.indexOf('show the person, once')).toBeLessThan(text.indexOf('## 4. A dispatch'));
  });

  it('records the acceptance of the plan as the agent\'s, with the dispatch of the planner', () => {
    expect(text).toMatch(/record the plan: `ledger approval` with `\{ "dispatch", "by", "who", "where" \}`, `by` `agent`/);
  });
});

describe('/babysit-pr', () => {
  it('goes on from a refusal for an approval the way /execute-issue does', () => {
    const text = flat(BABYSIT);
    expect(text).toMatch(/Before it dispatches anything on a task, register the tasks again as section 2 of `\/execute-issue` says/);
    expect(text).toMatch(/Any dispatch may be refused for a task with no approval of its current text: ask the person and record it as that section says; with nobody there \(under `\/loop`\), report the task as waiting for the person and do not ask again on each tick/);
  });
});

describe('the three skills', () => {
  it.each([GRILL, EXECUTE, BABYSIT])('%s does not name Agentistics', (file) => {
    expect(read(file)).not.toMatch(/agentistics/i);
  });
});
