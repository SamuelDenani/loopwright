/** What /babysit-pr and /grill-rfc say that a command cannot enforce, and what must not change in any of the three skills. */
import { describe, it, expect } from 'vitest';
import { callsIn, flat, read } from './skills-support.mjs';

const [EXECUTE, BABYSIT, GRILL] = ['execute-issue', 'babysit-pr', 'grill-rfc'].map((name) => `.claude/skills/${name}/SKILL.md`);
const babysit = flat(BABYSIT);
const rule = (n) => read(BABYSIT).split(/^\d\. \*\*/m)[n].replace(/\s+/g, ' ');

describe('what the three skills never do', () => {
  it.each([EXECUTE, BABYSIT, GRILL])('%s never merges', (file) => {
    expect(read(file)).not.toMatch(/gh pr merge|--auto\b/);
  });

  it('says so where a PR ends: nothing merges in /execute-issue, and /babysit-pr never merges', () => {
    expect(flat(EXECUTE)).toMatch(/Nothing\s+merges here/);
    expect(babysit).toMatch(/Merging is the user's decision — never merge/);
  });

  it('checks the hooks of the clone before the first push, and never pushes past a refusal', () => {
    const text = read(EXECUTE);
    expect(text.indexOf('git config core.hooksPath')).toBeGreaterThan(-1);
    expect(text.indexOf('git config core.hooksPath')).toBeLessThan(text.indexOf('git push'));
    expect(flat(EXECUTE)).toMatch(/never with `--no-verify`/);
  });

  it('opens the PR as a draft, and promotes it only with the gate green and `ready` at exit 0', () => {
    expect(read(EXECUTE)).toMatch(/gh pr create --draft/);
    expect(rule(4)).toMatch(/promote it only with both: the gate green on the head, \*\*and\*\*/);
    expect(rule(4)).toContain('ready --rfc <RFC> --task <task>');
    expect(rule(4)).toMatch(/at exit 0/);
  });

  it('keeps the Claude review of CI off by default', () => {
    expect(read('docs/loopwright/loop-harness.md')).toMatch(/The Claude review in CI is off by default/);
  });
});

describe('rules 5 to 7 of /babysit-pr', () => {
  it('keep their meaning', () => {
    expect(rule(5)).toMatch(/Never silently ignore a finding/);
    expect(rule(6)).toMatch(/fresh \*\*reviewer\*\*/);
    expect(rule(6)).toMatch(/After two rounds, stop and report what is open/);
    expect(rule(7)).toMatch(/run-gate/);
    expect(rule(7)).toMatch(/never merge/);
  });
});

describe('/babysit-pr on the ledger', () => {
  const calls = callsIn(read(BABYSIT)).map(({ words }) => words.slice(0, 2).join(' '));

  it('records a merge, finishes the task, and starts the next wave', () => {
    expect(calls).toEqual(expect.arrayContaining(['ledger merged', 'ledger closed', 'status --rfc', 'ready --rfc', 'pr-body --rfc']));
    expect(rule(1)).toMatch(/tracker\/cli\.mjs finish <task> --pr <pr>`/);
    expect(rule(1)).toMatch(/coordinator session then runs `\/execute-issue <RFC>` for the next wave/);
  });

  it('tells the person which tasks waited for a PR that closed with no merge', () => {
    expect(rule(1)).toMatch(/Closed, not merged.*`waitsOn`.*Tell the person which tasks waited/);
  });

  it('sends its fixes through the dispatch of /execute-issue, to the builder of the area of the failing file', () => {
    expect(rule(3)).toMatch(/straight to a \*\*coder\*\* with a `fix`.*as in `\/execute-issue` section 4: the area of the failing file leads/);
  });

  it('finds the RFC by the line that the text of the task has, and stays a draft with no gate', () => {
    expect(babysit).toMatch(/its RFC is the `Parent RFC:` line that\s+`node \.loopwright\/tracker\/cli\.mjs text <N>` prints/);
    expect(rule(4)).toMatch(/there is no verdict, so rules 3 and 7 do not apply.*stays a draft/);
  });
});

describe('/grill-rfc drafts', () => {
  const text = flat(GRILL);

  it('open with the Parent RFC line, carry paths and areas, and are approved as waves', () => {
    expect(text).toMatch(/a first line `Parent RFC: #<N>`/);
    expect(text).toMatch(/`Paths:`.*`Areas:`/);
    expect(text).toMatch(/as waves: what starts now, and what waits and for what/);
  });

  it('send what looks something up as the builder of the area, read only', () => {
    expect(text).toMatch(/\*\*investigator\*\*, sent as the builder of the area/);
    expect(callsIn(read(GRILL)).map(({ command }) => command)).toContain('brief');
  });

  it.each(['set-reviewer', 'sub-issue-reviewer'])('%s judges the paths of the drafts', (name) => {
    expect(flat(`.claude/agents/${name}.md`)).toMatch(/`Paths:`/);
  });

  it('flags two drafts with no edge between them whose paths overlap', () => {
    expect(flat('.claude/agents/set-reviewer.md')).toMatch(/no edge between them.*`Paths:` overlap/);
  });
});

describe('the wave that /grill-rfc shows', () => {
  it('says what loop.maxParallel is when the config has no such key or no file', () => {
    expect(flat(GRILL)).toMatch(/`loop\.maxParallel` of `\.loopwright\/config\.json` start together \(3, with no such key or no file\)/);
  });
});

describe('the size of the skills', () => {
  // The words each skill had before #54 moved them onto the CLI, and what #55 added for the investigator, after it cut what a command holds. #56 raised babysit-pr from 1489 to 1570 (+81) and execute-issue from 2140 to 2150 (+10): the files of a merge, and the audit at the end of an RFC. No rule of #54 was cut to pay for it. #33 put back the rules of #54 that its debts had cut (the native task, the coordinator that plays every lead, what waits and for what), and added the fetch before a diff against the base and the Paths field of the form: execute-issue 2150 to 2190 (+40, it is 2183). #63 moved the three skills onto `tracker` (`which`, `show`, `text`, `start`, `renew`, `trailer`, `pr`, `finish` and the rest, each with its exit codes), which replaced the `gh issue` calls and added the lease, the trailer and the text in the repo: execute-issue 2183 to 2420 (it is 2409), babysit-pr 1568 to 1710 (it is 1703), grill-rfc 2813 to 2875 (it is 2868). The review of #63 then asked for what they lacked: the labels of a task, the rule at exit 3, the RFC's own PR, the checkout on the feature branch, and the order of `start` and the worktree: execute-issue 2420 to 2475 (+55, it is 2469) and babysit-pr 1710 to 1757 (+47, it is 1752); grill-rfc stays at 2875 (it is 2874). #66 added the approval of each task (who approved it, the person asked once before the first dispatch, the plan accepted, the text filled by a command and not retyped, the tasks registered again at the start of each run and before babysit dispatches, a refusal with nobody there): execute-issue 2470 to 2627 (+157), babysit-pr 1751 to 1814 (+63) and grill-rfc 2874 to 2968 (+94). No sentence of the three was cut to pay for it. #70 added the one opening step (section 4 of execute-issue: the subagent and the worker as the two openers, the states that `worker wait` names and what the coordinator does with each, the line of `worker check` at the start of both skills, and the pointer of each place that dispatches an agent): execute-issue 2627 to 2874 (+247) and babysit-pr 1814 to 1854 (+40). The review of #70 added what the openers lacked: resuming with a live worker, `unknown` and `--stopped`, `needs-person` and `--told`, the ten minutes of a wait, the patch of an ended worker, `--workers` as an argument of both skills, and the task's worktree for the fixes of /babysit-pr: execute-issue 2874 to 3029 (+155) and babysit-pr 1854 to 1925 (+71). No sentence of the three was cut to pay for it. Taking the command that a person typed as the approval of its tasks then replaced the question of #66 and said what does not count as one: who started it, a later tick, a ruling: execute-issue 3034 to 3157 (+123), and babysit-pr got shorter (1910 to 1909). Lines only measure the wrapping.
  it.each([[EXECUTE, 3158], [BABYSIT, 1932], [GRILL, 2975]])('%s has fewer than %i words', (file, before) => {
    expect(read(file).split(/\s+/).filter(Boolean).length).toBeLessThan(before);
  });
});
