/** The parts of the /onboard text that say what the coordinator does with the agents, the interview, the branch and the PR. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { QUESTIONS } from '../loop/lib/answers.mjs';

const SKILL = join(resolve(import.meta.dirname, '../..'), '.claude/skills/onboard/SKILL.md');
const read = () => readFileSync(SKILL, 'utf8');

/** The text of one numbered section of the skill. */
const raw = (n) => read().split(/^## /m).find((part) => part.startsWith(`${n}.`));
const section = (n) => raw(n).replace(/\s+/g, ' ');

describe('the mappers that /onboard dispatches', () => {
  const text = section(5);

  it('go back to the mapper of that area only, twice at most, then the area is reported as not mapped', () => {
    expect(text).toMatch(/same area's mapper/);
    expect(text).toMatch(/REFUSED lines/);
    expect(text).toMatch(/At most twice/);
    expect(text).toMatch(/not mapped/);
    expect(text).toMatch(/never dispatches an area that `status` does not list as missing/);
  });

  it('are given the files of rest and what is off limits, and their reply is taken out of a code fence', () => {
    expect(text).toMatch(/`next\.rest`/);
    expect(text).toMatch(/`offLimits`/);
    expect(text).toMatch(/taken out of the fence/);
  });

  it('get the JSON passed on as it is', () => {
    expect(text).toMatch(/passes the JSON on as it is/);
  });
});

describe('the writers that /onboard dispatches', () => {
  const text = section(7);

  it('go back as the mappers do, twice at most, then the persona is reported as not written', () => {
    expect(text).toMatch(/as in section 5, at most twice/);
    expect(text).toMatch(/not written/);
  });

  it('give the writer of a reviewer the whole history of the area, to pick the fixes from', () => {
    expect(text).toContain('git log --oneline -30 -- <the area\'s paths>');
    expect(text).not.toContain('--grep');
    expect(text).toMatch(/writer picks the fixes/);
  });

  it('get the JSON passed on as it is', () => {
    expect(text).toMatch(/passed on as it is/);
  });
});

describe('the interview of /onboard', () => {
  it('has a row for each question of the CLI, in its order', () => {
    const keys = [...raw(4).matchAll(/^\| `(\w+)` \|/gm)].map(([, key]) => key);
    expect(keys).toEqual(QUESTIONS.map(({ key }) => key));
  });

  it('has the coordinator fix a refusal about the shape, and the person answer one about the content', () => {
    expect(section(4)).toMatch(/A refusal about the shape is fixed by the coordinator\. A refusal about the content goes back to the person/);
  });

  it('takes "I don\'t know" as an answer, and lists it as not checked', () => {
    expect(section(4)).toMatch(/"I don't know" is an answer/);
    expect(section(4)).toMatch(/Nobody checked/);
  });
});

describe('the branch and the PR of /onboard', () => {
  it('reads the default branch in three ways, and looks for its own branch on origin', () => {
    const text = section(1);
    expect(text).toContain('git symbolic-ref --short refs/remotes/origin/HEAD');
    expect(text).toContain('git fetch origin chore/onboarding');
    expect(text).toMatch(/else ask the person/);
    expect(text).toMatch(/one local branch/);
    expect(text).toMatch(/nowhere to go/);
  });

  it('commits the layer of a repo that has just been installed, and goes on past what an interrupted phase left', () => {
    const text = section(1);
    expect(text).toContain('chore: install loopwright');
    expect(text).toMatch(/every dirty file is one that onboarding writes/);
  });

  it('adds only the files that changed, takes the target of a link, and never a second PR', () => {
    const text = section(2);
    expect(text).toMatch(/only the files of the list above that `git status --porcelain` shows changed/);
    expect(text).toMatch(/that is a link, the target/);
    expect(text).toMatch(/Else, if `gh pr list --repo <owner>\/<repo> --head chore\/onboarding --state open` finds a PR, give its link and stop/);
    expect(text).toMatch(/Never a second PR/);
  });

  it('makes the survey and the interview one commit, and names two phases left in one tree', () => {
    const text = section(2);
    expect(text).toMatch(/The survey and the interview are one: /);
    expect(text).toMatch(/one commit, naming both/);
    expect(text).toContain('`chore(onboarding): survey and interview`');
    expect(text).toMatch(/The check's comes when `next` becomes `personas`, and the last when `status` exits 0/);
  });

  it('asks once before it commits the layer, and the installer\'s change to CLAUDE.md goes in it', () => {
    expect(section(1)).toMatch(/show the `git status --short` list, ask once[^]*the installer's change to `CLAUDE\.md` too/);
  });

  it('keeps the phases of its description in the order of the CLI', () => {
    const description = read().match(/^description: (.*)$/m)[1];
    const at = ['Surveys', 'interviews', 'maps', 'runs each area', 'writes a builder', 'opens one PR'].map((part) => description.indexOf(part));
    expect(at.every((place) => place > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe('CLAUDE.md in the commits of /onboard', () => {
  it('is the person\'s when it is changed as a phase starts, and the CLI\'s when a call of the CLI changed it', () => {
    const text = section(2);
    expect(text).toMatch(/A `CLAUDE\.md` that `git status` shows changed when a phase starts, before you call the CLI in it, is the person's: stop/);
    expect(text).toMatch(/One that a CLI call changed is the CLI's: it goes in the commit of that phase, and what `onboard add` writes in the first commit after it/);
  });

  it('does not take a CLAUDE.md that was left changed for the CLI\'s own write: that of an interrupted phase is the person\'s to settle', () => {
    expect(section(1)).not.toMatch(/`\.loopwright\/personas\/`, `CLAUDE\.md`/);
    expect(section(1)).toMatch(/`CLAUDE\.md` is the person's here/);
  });
});

describe('the PR of /onboard', () => {
  it('pushes plain, and uses the lease only when the earlier PR was squash merged or rebased, and never -f', () => {
    const text = section(8);
    expect(text).toMatch(/Push plain, always/);
    expect(text).toMatch(/Only when it is refused because the earlier PR of the branch was squash merged or rebased \(it is merged and none is open\), use `git push --force-with-lease -u origin chore\/onboarding`/);
    expect(text).toMatch(/Never `-f`/);
    expect(read()).not.toMatch(/git push (-f\b|--force(?!-))/);
  });

  it('opens the PR as a draft, and settles a proposal before it, by the choice of the person only', () => {
    const text = section(8);
    expect(text).toMatch(/gh pr create --repo <owner>\/<repo> --draft /);
    expect(text).toMatch(/settle `personas\.proposals`/);
    expect(text).toMatch(/Only their choice does either/);
  });

  it('lists the files of rest past the 200 given as not checked', () => {
    expect(section(8)).toMatch(/files of `rest` past the 200 given/);
  });

  it('leaves --draft out only when the commands list a gate', () => {
    expect(section(8)).toMatch(/Leave `--draft` out only when `node \.loopwright\/loop\/cli\.mjs commands` lists a gate/);
  });
});

describe('the phases of /onboard', () => {
  it('check before the personas, as the CLI does', () => {
    expect(section(6)).toMatch(/^6\. Check \(`next\.action` is `check`\)/);
    expect(section(7)).toMatch(/^7\. Personas/);
  });

  it('send a command that cannot run back to the mapper, and take only a test that runs and fails to the person', () => {
    const text = section(6);
    expect(text).toMatch(/not a red test: the REFUSED lines go back to that area's mapper/);
    expect(text).toMatch(/126 or 127/);
    expect(text).toMatch(/A test that runs and fails goes to the person/);
    expect(text).toMatch(/never edits a report itself/);
  });

  it('say that every area has two names, rest included', () => {
    expect(raw(4)).toMatch(/Every area has two, `rest` included/);
  });

  it('send no mapper for a rest with nothing left, and write the call of commands whole', () => {
    expect(section(5)).toMatch(/With a total of 0 there is nothing to map: send no mapper/);
    expect(read().match(/`loop commands`/g)).toBeNull();
  });
});
