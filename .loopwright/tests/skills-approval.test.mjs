/** Nothing is dispatched without a recorded approval: what the three skills say about who approves, and when. */
import { describe, it, expect } from 'vitest';
import { flat, read } from './skills-support.mjs';

const GRILL = '.claude/skills/grill-rfc/SKILL.md';
const EXECUTE = '.claude/skills/execute-issue/SKILL.md';
const BABYSIT = '.claude/skills/babysit-pr/SKILL.md';

describe('/grill-rfc, after the person approves the set and the tasks exist', () => {
  const text = flat(GRILL);

  it('registers the set with the text of each task, then records one approval each, with the words of the person', () => {
    expect(text).toMatch(/register the set as section 2 of `\/execute-issue` does, with `node \.loopwright\/loop\/cli\.mjs ledger tasks --rfc <N> --input <file>` and each task's `text`.*`node \.loopwright\/loop\/cli\.mjs ledger approval --rfc <N> --input <file>` with `\{ "task", "by", "who", "where" \}`/);
    expect(text).toMatch(/`by` is `person`, `who` their name and `where` their own words of approval/);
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

  it('registers a task with its text, as `text <ref>` prints it', () => {
    expect(text).toMatch(/"labels": \[\], "text": "\.\.\."/);
    expect(text).toMatch(/`text` is what `text <ref>` prints/);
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
    expect(flat(BABYSIT)).toMatch(/`fix` refused for a task with no approval of its current text: ask the person and record it as section 2 of `\/execute-issue` says/);
  });
});

describe('the three skills', () => {
  it.each([GRILL, EXECUTE, BABYSIT])('%s does not name Agentistics', (file) => {
    expect(read(file)).not.toMatch(/agentistics/i);
  });
});
