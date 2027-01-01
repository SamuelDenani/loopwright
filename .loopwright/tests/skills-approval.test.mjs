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

  it('takes the command that the person typed as the approval of every open task it names, and asks nothing', () => {
    expect(text).toMatch(/asking the person anything\. The command that they typed approves its tasks \(section 2\)/);
    expect(text).toMatch(/A person who types `\/execute-issue <N>` approves every open task of `<N>` with the text that it has now: ask nothing, and wait for no answer/);
    expect(text).not.toMatch(/show the person, once|one exception/);
  });

  it('records that approval before the first dispatch, as the person\'s, with the command as its words, and says which tasks it covered', () => {
    expect(text).toMatch(/each one that `status` says waits for an approval.*`node \.loopwright\/loop\/cli\.mjs ledger approval --rfc <RFC> --input <file>` with `\{ "task", "by", "who", "where" \}`: `by` is `person`, `who` their GitHub login, `where` the command as they typed it/);
    expect(text).toMatch(/Then say in one line which tasks that covered, and which of them had changed since an earlier approval/);
    expect(text.indexOf('A person who types')).toBeLessThan(text.indexOf('## 4. A dispatch'));
  });

  it('never takes a command that an agent started for the approval of a person: the task is reported and the others go on', () => {
    expect(text).toMatch(/Only what the person typed counts\. Started by an agent \(the next wave after a merge, a loop, another session\), the command approves nothing/);
    expect(text).toMatch(/a task that waits does not start, the others go on, and the report says that typing the command approves it/);
  });

  it('goes on after a ruling that changes a criterion, with the words of whoever decided and no new question', () => {
    expect(text).toMatch(/A ruling that changes a criterion: register again, and record the approval with the words of whoever decided, with no new question/);
    expect(text).toMatch(/What an agent decided, or says that a person told it, is `by` `agent`/);
  });

  it('keeps the real stops', () => {
    expect(text).toMatch(/Stop for a destructive, irreversible or security-sensitive action, and for a product change that the RFC, the map and the code do not settle/);
  });

  it('records the acceptance of the plan as the agent\'s, with the dispatch of the planner', () => {
    expect(text).toMatch(/record the plan: `ledger approval` with `\{ "dispatch", "by", "who", "where" \}`, `by` `agent`/);
  });
});

describe('/babysit-pr', () => {
  it('takes the command that the person typed as the approval on its first tick, and asks nothing on any other', () => {
    const text = flat(BABYSIT);
    expect(text).toMatch(/Before it dispatches anything on a task, register the tasks again as section 2 of `\/execute-issue` says/);
    expect(text).toMatch(/A person who types `\/babysit-pr` approves the tasks of its PRs as that section says, on the first tick\. A later tick approves nothing, nor does an agent that starts it: a task that waits for an approval is reported once, and never asked about/);
    expect(text).not.toMatch(/ask the person and record it/);
  });
});

describe('the three skills', () => {
  it.each([GRILL, EXECUTE, BABYSIT])('%s does not name Agentistics', (file) => {
    expect(read(file)).not.toMatch(/agentistics/i);
  });
});
