/** What the skills say about resuming, `unknown`, `needs-person`, and the flag that is an argument of the skill: text that no command holds. */
import { describe, it, expect } from 'vitest';
import { flat, read } from './skills-support.mjs';
import { usageOf } from './workers-support.mjs';

const [EXECUTE, BABYSIT] = ['execute-issue', 'babysit-pr'].map((name) => `.claude/skills/${name}/SKILL.md`);
const part = (read(EXECUTE).match(/^### Open the agent\n[\s\S]*?(?=^## )/m)?.[0] ?? '').replace(/\s+/g, ' ');
const section = (n) => read(EXECUTE).split(/^## /m).find((one) => one.startsWith(`${n}.`)).replace(/\s+/g, ' ');
const rule = (n) => read(BABYSIT).split(/^\d\. \*\*/m)[n].replace(/\s+/g, ' ');

describe('resuming with workers', () => {
  it('looks at `worker status` first and does what each line says: opening or waiting is opened again, live is waited for, never made again, returned is closed', () => {
    expect(part).toMatch(/When resuming, run `node \.loopwright\/loop\/cli\.mjs worker status --rfc <RFC>` first, whoever opens: a worker may be live from an earlier session\. Do what each line says\. `opening` or `waiting` is opened again, live is waited for, never made again \(`--reason` is refused while it is live\), `returned` is closed/);
    expect(part.indexOf('When resuming')).toBeGreaterThan(-1);
    expect(part.indexOf('When resuming')).toBeLessThan(part.indexOf('- **Subagent**'));
    expect(part.indexOf('When resuming')).toBeLessThan(part.indexOf('- **Worker**'));
  });

  it('shows the flag of `worker check` in the code block of section 0', () => {
    expect(read(EXECUTE)).toMatch(/```bash\nnode \.loopwright\/tracker\/cli\.mjs which\nnode \.loopwright\/loop\/cli\.mjs worker check \[--workers <value>\]\n```/);
  });

  it('is pointed at by the resuming list and by /babysit-pr, with no word of worker of their own', () => {
    expect(section(1)).toMatch(/made again with `--reason` \(section 4, which says first how to tell that it ended\)/);
    expect(flat(BABYSIT)).toMatch(/a dispatch that is open is looked up first as the Resuming part of section 4 of `\/execute-issue` says/);
  });

  it('says that the uncommitted work of an ended worker is in the patch that the prompt names, not in `git diff`', () => {
    expect(part).toMatch(/its uncommitted work is in the patch that the prompt names, not in `git diff`/);
  });
});

describe('/babysit-pr in the worktree of the task', () => {
  it('works there when the agents are sessions: `git worktree list`, made as section 3 does when gone, and never a checkout in the main one', () => {
    expect(rule(3)).toMatch(/Check out the branch\. When section 4 opens the agents as sessions, do it in the task's worktree \(`git worktree list`; section 3 of `\/execute-issue` makes it if it is gone\), never by a checkout in the main one/);
  });
});

describe('the flag of the skill', () => {
  it('is an argument of both skills, and /execute-issue passes it on to /babysit-pr', () => {
    expect(read(EXECUTE).split('---')[1]).toContain('Usage - /execute-issue <reference> [--workers <value>]');
    expect(read(BABYSIT).split('---')[1]).toContain('[--workers <value>]');
    expect(flat(EXECUTE)).toMatch(/`--workers <value>` may follow the reference: it is an argument of the skill, and goes to `worker check`, `worker open` and `\/babysit-pr`/);
    expect(flat(BABYSIT)).toMatch(/`--workers <value>` may follow the PR numbers: it is an argument of the skill/);
    expect(section(10)).toMatch(/`\/babysit-pr <pr-number>` .*`--workers <value>` when the person gave one/);
  });

  it('is on the `open` line, and in the line of `worker check` at the start of both', () => {
    expect(part).toMatch(/worker open <id> --rfc <RFC>` \(`--workers <value>` too, when the person gave one\)/);
    expect(flat(BABYSIT)).toMatch(/worker check` \(`--workers <value>` when the person gave one;/);
  });
});

describe('what the leader does with each line of `wait`', () => {
  it('waits with a call that may last ten minutes, and again at its own timeout', () => {
    expect(part).toMatch(/with a timeout of 10 minutes for the call, again at its own timeout/);
  });

  it('tells the person of `needs-person`, then waits again with `--told`', () => {
    expect(part).toMatch(/`needs-person`: tell the person which window, never answer for them, and `wait` again with `--told <id>`/);
  });

  it('tells the person after two waits that end with `unknown`, stops waiting on it, and ends it with `--stopped` once the window is closed', () => {
    expect(part).toMatch(/`unknown`, after two waits that end with it: tell the person and stop waiting on that one; once they closed its window, add `--stopped "<said>"` to `worker end`/);
  });

  it('tells the person of any refusal at once, and waits only for no room, and stops when nothing runs', () => {
    expect(part).toMatch(/Only for no room \(`no room for`\) the dispatch waits: go on with what runs, and open it again after the next answer; with nothing running, stop/);
  });

  it('records the answer before it closes the worker, and opens a new dispatch after `end`', () => {
    expect(part).toMatch(/`answered`: record it with the command that its line ends with \(it goes to the task's worktree\), and then `node \.loopwright\/loop\/cli\.mjs worker close <id> --rfc <RFC>`/);
    expect(part).toMatch(/worker end <id> --rfc <RFC>`, then a new dispatch/);
  });
});

describe('the flags that the skills name for `worker`', () => {
  it('are in the usage lines of `loop worker`', async () => {
    const known = new Set(Object.values(await usageOf()).flatMap(({ flags }) => [...flags.keys()]));
    // `--reason` is a flag of `ledger dispatch`, which the calls of the skills check; only those of `worker` are looked for here.
    const named = [...new Set([...part.matchAll(/`(--[a-z]+)/g)].map(([, flag]) => flag.slice(2)))].filter((flag) => flag !== 'reason');
    expect(named).toEqual(expect.arrayContaining(['workers', 'told', 'stopped']));
    expect(named.filter((flag) => !known.has(flag))).toEqual([]);
  });
});
