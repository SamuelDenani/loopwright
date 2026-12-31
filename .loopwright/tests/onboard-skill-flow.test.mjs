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
  const text = section(6);

  it('go back as the mappers do, twice at most, then the persona is reported as not written', () => {
    expect(text).toMatch(/as in section 5, at most twice/);
    expect(text).toMatch(/not written/);
  });

  it('keep the builder persona from the writer of the reviewer, and give it the history of the fixes', () => {
    expect(text).toMatch(/not to open the builder persona/);
    expect(text).toContain('git log --oneline -20 -i --grep=fix -- <the area\'s paths>');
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
    expect(text).toMatch(/then ask the person/);
    expect(text).toMatch(/nowhere to be pushed/);
  });

  it('commits the layer of a repo that has just been installed, and goes on past what an interrupted phase left', () => {
    const text = section(1);
    expect(text).toContain('chore: install loopwright');
    expect(text).toMatch(/every dirty file is one that onboarding writes/);
  });

  it('adds only the files that changed, and never a second PR', () => {
    const text = section(2);
    expect(text).toMatch(/only the files of the list above that `git status --porcelain` shows changed/);
    expect(text).toMatch(/Never a second PR/);
  });

  it('opens the PR as a draft, and settles a proposal before it', () => {
    const text = section(8);
    expect(text).toMatch(/gh pr create --draft /);
    expect(text).toMatch(/settle `personas\.proposals`/);
  });
});
