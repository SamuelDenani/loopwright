/** What the skills say for a session that goes on, a task that did not go straight, and a PR that ended: the text that no command can hold. */
import { describe, it, expect } from 'vitest';
import { flat, read } from './skills-support.mjs';

const [EXECUTE, BABYSIT, GRILL] = ['execute-issue', 'babysit-pr', 'grill-rfc'].map((name) => `.claude/skills/${name}/SKILL.md`);
const section = (n) => read(EXECUTE).split(/^## /m).find((part) => part.startsWith(`${n}.`)).replace(/\s+/g, ' ');
const rule = (n) => read(BABYSIT).split(/^\d\. \*\*/m)[n].replace(/\s+/g, ' ');

describe('/execute-issue in a session that goes on', () => {
  it('finds the worktree of a task by its branch, with git worktree list', () => {
    expect(section(1)).toMatch(/worktree is the one `git worktree list` shows on its branch `task\/<N>-\.\.\.`/);
  });

  it('never throws away the edits of an agent that is gone: the next coder reads them with git diff and keeps or undoes them', () => {
    expect(section(1)).toMatch(/Uncommitted edits of an agent that is gone are never thrown away/);
    expect(section(1)).toMatch(/told in `step\.text` to read them with `git diff` and keep or undo them/);
  });

  it('asks for a clean worktree only of a task that starts', () => {
    expect(section(3)).toMatch(/for a task that starts, its worktree is not clean/);
  });

  it('goes on from where status says a task stopped: a task at paths runs paths again, and a blocked one goes on with a ruling', () => {
    expect(section(1)).toMatch(/goes on from where `status` says it stopped/);
    expect(section(1)).toMatch(/stopped at `paths`: run it again/);
    expect(section(1)).toMatch(/a `blocked` task goes on with a ruling once what it waited for is there/);
  });

  it('records a PR that merged or closed while nobody watched, before next, and finishes the task', () => {
    const text = section(1);
    expect(text).toMatch(/shows as anything but `waiting`, `merged` or `closed` may have merged or closed while nobody watched/);
    expect(text).toMatch(/gh pr list --repo <owner>\/<repo> --head <its branch> --state all --json number,state,mergeCommit/);
    expect(text.indexOf('ledger merged')).toBeGreaterThan(-1);
    expect(text).toMatch(/before `next`, record `ledger merged`.*ledger closed.*run `finish <N> --pr <pr>` as `\/babysit-pr` does/);
  });
});

describe('/execute-issue when a PR ended', () => {
  it('gives the body of ledger closed where it sends a PR that closed, and does not send to a section that has only merged', () => {
    expect(section(1)).toMatch(/ledger closed --rfc <RFC> --input <file>` \(`\{ "task", "why" \}`\)/);
    expect(section(1)).not.toMatch(/as in section 2/);
  });

  it('tells the person which tasks waited for a PR that closed', () => {
    expect(section(1)).toMatch(/ledger closed.*tell the person which tasks waited for it/);
  });
});

describe('/execute-issue when registering', () => {
  it('stops and reports a single task with an open blocker, and never leaves an edge out to get past a refusal', () => {
    expect(section(2)).toMatch(/if a blocker of it is open, stop and report; never leave an edge out to get past a refusal/);
  });

  it('says where the pr and the commit of a blocker that merged come from, and that no Paths line means no paths', () => {
    expect(section(2)).toMatch(/gh pr list --repo <owner>\/<repo> --state merged --search "#<N>" --json number,mergeCommit/);
    expect(section(2)).toMatch(/`commit` is `mergeCommit\.oid`/);
    expect(section(2)).toMatch(/no `Paths:` line is registered with `paths: \[\]`, and so runs alone/);
  });
});

describe('/execute-issue when a task does not go straight', () => {
  it('puts the failed check of the lead in step.text, and leaves the findings of the review to the prompt', () => {
    expect(section(7)).toMatch(/A failed check, or a blocker or major finding, is a round\. Dispatch a coder with the same `step`, whose `text` has your failed check, and then a review of the fix\./);
  });

  it('reviews the branch against the base with the coder dispatches that came back done, and stops at five rounds with a draft', () => {
    expect(section(8)).toMatch(/`diff` as `git diff <ref>\.\.\.HEAD`, `<ref>` being the one that `paths --diff` says it changed against, `reviews` the ids of the task's coder dispatches that came back done/);
    expect(section(8)).toMatch(/Five rounds at most, as in section 7: at the cap the PR stays a draft and the person gets the open findings/);
  });

  it('rules on outside-scope for this task, tells the owner on its task, and hands what a lead cannot settle to the coordinator', () => {
    expect(section(5)).toMatch(/Record a ruling on this task that says where, and comment on the owner \(`node \.loopwright\/tracker\/cli\.mjs comment <owner-task> --body-file <file>`\); with no owner, tell the person/);
    expect(flat(EXECUTE)).toMatch(/It writes no product code either: every change is a coder dispatch\. A question it cannot settle is its last message/);
  });
});

describe('/babysit-pr when a PR ends or has no gate', () => {
  it('says the next wave is started by the coordinator session, and that a closed blocker holds what waits until the person answers', () => {
    expect(rule(1)).toMatch(/The coordinator session then runs `\/execute-issue <RFC>`/);
    expect(rule(1)).toMatch(/They do not start until the person answers, with words that `ledger force` records/);
  });

  it('registers a task PR with no ledger by section 2 of /execute-issue', () => {
    expect(flat(BABYSIT)).toMatch(/registered first by section 2 of `\/execute-issue` if it has no ledger/);
  });

  it('has a trigger that fits a PR with no gate, and the comment names the short hash of the head, so that a later tick knows it is there', () => {
    expect(read(BABYSIT)).not.toMatch(/\*\*Gate green and PR is draft\*\*/);
    expect(rule(4)).toMatch(/^Draft PR, with the gate green or no gate\*\*/);
    expect(rule(4)).toMatch(/one comment that names the short hash of the head/);
  });

  it('comments once per head when there is no gate, and keeps watching the PR for its merge or its close', () => {
    expect(rule(4)).toMatch(/Say why in one comment that names the short hash of the head.*and keep watching the PR for its merge or its close/);
    expect(rule(4)).not.toMatch(/drop the PR/);
  });

  it('points to section 8 of /execute-issue for the review that is missing', () => {
    expect(rule(4)).toMatch(/dispatched as in section 8 of `\/execute-issue`/);
  });
});

describe('/grill-rfc drafts and look-ups', () => {
  const text = flat(GRILL);

  it('writes Paths in one syntax, each path in backticks and separated by commas, which /execute-issue takes off', () => {
    expect(text).toMatch(/each `dir\/\*\*` or an exact file in backticks, separated by commas: ``Paths: `a\/\*\*`, `b\/notes\.md` ``/);
    expect(section(2)).toMatch(/\(each path in backticks, which come off\)/);
  });

  it('says that next has the last word on the waves, since it also counts shared files and other RFCs', () => {
    expect(text).toMatch(/`next` has the last word once the issues exist: it also counts shared files and other RFCs/);
  });
});

describe('the agents, with what the prompt now carries', () => {
  it('has the reviewer know the step text, the rulings and the base branch that its prompt ends with', () => {
    expect(flat('.claude/agents/reviewer.md')).toMatch(/for a step review, the text of the step that each reviewed dispatch did; for a branch review, the rulings on the task/);
  });

  it('has the reviewer of a branch check each thing that the coders and the step reviews did not check, or repeat it in its own `notChecked`', () => {
    expect(flat('.claude/agents/reviewer.md')).toMatch(/and what the coders and the step reviews did not check: check each one, or repeat it in your own `notChecked`/);
  });

  it('has the coder ask for one json block, and name where the ledger records come: after the brief, before how to answer', () => {
    const text = flat('.claude/agents/coder.md');
    expect(text).toMatch(/one json block/);
    expect(text).toMatch(/what the ledger records/);
    expect(text).toMatch(/after your brief and before how to answer/);
    expect(text).not.toMatch(/end of your prompt/);
  });

  it('has the coder read the findings of the review and the uncommitted edits that an agent before it left', () => {
    expect(flat('.claude/agents/coder.md')).toMatch(/findings and the criteria that the last review of your step, or the last branch reviews, did not find met/);
    expect(flat('.claude/agents/coder.md')).toMatch(/read them with `git diff` and keep or undo each one/);
  });

  it('has the planner know that its prompt names the base branch', () => {
    expect(flat('.claude/agents/planner.md')).toMatch(/Your prompt names the base branch/);
  });
});
