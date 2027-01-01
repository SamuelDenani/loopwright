/** What /execute-issue says that a command cannot enforce: where it starts, how it dispatches, and what it never does. */
import { describe, it, expect } from 'vitest';
import { OUTCOMES } from '../loop/lib/outcome.mjs';
import { callsIn, flat, read } from './skills-support.mjs';

const SKILL = '.claude/skills/execute-issue/SKILL.md';
const text = flat(SKILL);
const used = callsIn(read(SKILL)).map(({ words }) => words.slice(0, 2).join(' ') + (words.includes('--diff') ? ' --diff' : ''));
/** The text of one numbered section. */
const section = (n) => read(SKILL).split(/^## /m).find((part) => part.startsWith(`${n}.`)).replace(/\s+/g, ' ');

describe('how /execute-issue starts', () => {
  it('asks `onboard status`, then reads `status --rfc`, before it registers or starts anything', () => {
    expect(used.indexOf('onboard status')).toBe(0);
    expect(used.indexOf('worker check')).toBe(1);
    expect(used.indexOf('status --rfc')).toBe(2);
    expect(used.indexOf('status --rfc')).toBeLessThan(used.indexOf('ledger tasks'));
    expect(text).toMatch(/Resuming, in a fresh session or after a compaction:/);
  });

  it('makes a dispatch again with a reason when its session ended, and answers a question that waits', () => {
    expect(section(1)).toMatch(/open from a session that ended is made again with `--reason`/);
    expect(section(1)).toMatch(/a question that waits is answered/);
  });

  it('registers from the approved set, with a base that is read from the repo and never assumed', () => {
    expect(section(2)).toMatch(/`Paths:` line/);
    expect(section(2)).toContain('git symbolic-ref --short refs/remotes/origin/HEAD');
    expect(section(2)).toMatch(/Never assume `main`/);
    expect(text).not.toMatch(/origin\/main|from main\b/);
  });

  it('registers a single task alone, under its RFC', () => {
    expect(section(2)).toMatch(/registers that task alone, under its RFC/);
  });
});

describe('a wave of /execute-issue', () => {
  it('is what `next` says, and the person is asked nothing, only shown', () => {
    expect(section(3)).toContain('next --rfc <RFC>');
    expect(section(3)).toMatch(/The person is asked nothing/);
  });

  it('forces a task that waits only with the person\'s own words, which are never written for them', () => {
    expect(section(3)).toMatch(/only with the person's own words, recorded with .*ledger force/);
    expect(section(3)).toMatch(/never write them for them/);
  });

  it('has two levels, and the coordinator plays every lead where the host does not let an agent open agents', () => {
    expect(text).toMatch(/The \*\*coordinator\*\*.*writes and reviews no code/);
    expect(text).toMatch(/With one task, one session plays both/);
    expect(text).toMatch(/Where the host does not let an agent open agents, the coordinator plays every lead, and the ledger keeps the tasks apart/);
  });

  it('keeps a native task per task and step for the person\'s view, and says that `status` is the record', () => {
    expect(section(3)).toContain('Keep a native task (TaskCreate) per task and step for the person\'s view; `status` is the record.');
  });

  it('reads the paths of a task from the `Paths:` line or from the Paths field of the form', () => {
    expect(section(2)).toMatch(/`paths` from the `Paths:` line or the Paths field of the form/);
  });

  it('says what waits and for what, when it starts to babysit', () => {
    expect(section(10)).toMatch(/report the PR, the base, the gate and what waits and for what/);
  });

  it('updates a waiting branch onto the base as the remote has it: fetch, then merge', () => {
    expect(section(8)).toMatch(/\(`git fetch origin`, then `git merge origin\/<base>`\)/);
  });

  it('never asks whether to run in parallel or one after the other', () => {
    expect(text).not.toMatch(/parallel|sequential/i);
  });
});

describe('a dispatch of /execute-issue', () => {
  it('goes through `ledger dispatch` and `ledger return`, and tells the agent to read the prompt file, with the model and the label', () => {
    expect(used).toEqual(expect.arrayContaining(['ledger dispatch', 'ledger return']));
    expect(section(4)).toMatch(/tell it to read the prompt file and follow it: never paste the text/);
    expect(section(4)).toMatch(/with that `model` and `label`/);
  });

  it('makes the worktree in a folder that the session may use, and gives a branch reviewer the range of the base as the remote has it', () => {
    expect(section(3)).toMatch(/in a folder that this session may use \(`\/add-dir` when it is outside/);
    expect(section(8)).toMatch(/git fetch origin\s+node .*paths .*--diff/);
    expect(section(8)).toMatch(/`diff` as `git diff <ref>\.\.\.HEAD`, `<ref>` being the one that `paths --diff` says it changed against/);
  });

  it('sends a refusal back to the same agent, twice at most', () => {
    expect(section(4)).toMatch(/go back to the same agent, at most twice/);
  });

  it.each(OUTCOMES)('knows what to do with %s', (outcome) => {
    expect(section(5)).toContain(`\`${outcome}\``);
  });

  it('keeps what the coordinator may rule, and what goes to the person', () => {
    expect(section(5)).toMatch(/A product change goes to the person/);
    expect(section(5)).toMatch(/never into this one in silence/);
  });
});

describe('the task flow of /execute-issue', () => {
  it('compares the plan with what runs, and the real diff before the PR', () => {
    expect(used).toEqual(expect.arrayContaining(['paths --rfc', 'paths --rfc --diff', 'ready --rfc']));
    expect(used.indexOf('paths --rfc')).toBeLessThan(used.indexOf('paths --rfc --diff'));
    expect(section(6)).toMatch(/Exit 1: the task waits/);
  });

  it('keeps the step loop: five rounds, a fresh and more capable coder from the fourth, the same step for a finding', () => {
    expect(section(7)).toMatch(/Five at most;/);
    expect(section(7)).toMatch(/from the fourth the coder is fresh and more capable \(`model` with `modelReason`\)/);
    expect(section(7)).toMatch(/the same `step` again, and its prompt already carries the findings of the last review; `fix` is for what belongs to no step/);
  });

  it('has one reviewer per area that the diff touches, all at once, with scope branch', () => {
    expect(section(8)).toMatch(/\*\*reviewer\*\* per area at once, each with `scope: branch`/);
    expect(section(8)).toMatch(/spec \(`docs\/specs\/issue-<N>\.md`\) is no area's file: nobody reviews it, and each reviewer reads it \(`readFirst`\)/);
    expect(section(8)).toMatch(/Together they answer every criterion/);
  });
});
