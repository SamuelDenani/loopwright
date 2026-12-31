/** Where the skills send the investigator: when the cause is unknown, and always before a second fix of the same finding. */
import { describe, it, expect } from 'vitest';
import { flat, read } from './skills-support.mjs';

const [EXECUTE, BABYSIT, GRILL] = ['execute-issue', 'babysit-pr', 'grill-rfc'].map((name) => `.claude/skills/${name}/SKILL.md`);
const rule = (n) => read(BABYSIT).split(/^\d\. \*\*/m)[n].replace(/\s+/g, ' ');
const section = (n) => read(EXECUTE).split(/^## /m).find((part) => part.startsWith(`${n}.`)).replace(/\s+/g, ' ');

describe('/babysit-pr on a red gate', () => {
  it('sends a blocker that names its own cause, such as a lint or type error with its line, straight to a coder', () => {
    expect(rule(3)).toMatch(/names its own cause \(a lint or type error with its line.*\).*straight to a \*\*coder\*\*/);
  });

  it('sends a blocker whose cause is unknown to an investigator first, and the coder then names the investigation', () => {
    expect(rule(3)).toMatch(/cause is unknown.*\*\*investigator\*\*.*`investigation`/);
  });

  it('sends one before a second fix of the same finding, whatever the blocker names', () => {
    expect(rule(3)).toMatch(/Before a second fix of the same finding.*\*\*investigator\*\*/);
  });

  it('gives every fix a finding that stays the same between rounds', () => {
    expect(rule(3)).toMatch(/`finding`.*stays the same between rounds/);
  });
});

describe('the fix loop of /execute-issue', () => {
  it('opens the investigator as a role of a dispatch, with a symptom, beside the planner, the coder and the reviewer', () => {
    expect(section(4)).toMatch(/\(`planner`, `coder`, `investigator` or `reviewer`\)/);
    expect(section(4)).toMatch(/investigator.*`symptom`/);
  });

  it('sends it when the cause of a failed check or finding is unknown, and always before a second fix of the same finding', () => {
    expect(section(7)).toMatch(/cause is unknown.*investigator/);
    expect(section(7)).toMatch(/always before a second fix of the same finding/);
  });

  it('hands the cause on by reference, with a finding, and never copies it by hand', () => {
    expect(section(4)).toMatch(/`finding`.*`investigation`.*the id of an investigation of this task that came back `done`/);
    expect(section(4)).toMatch(/`cause`.*never both/);
  });

  it('sends the fix of the gate, in section 8, the same way', () => {
    expect(section(8)).toMatch(/as in section 7/);
  });
});

describe('/grill-rfc look-ups', () => {
  it('go to the investigator, whose answer says where the fact is, what it is, and what else was checked', () => {
    const text = flat(GRILL);
    expect(text).toMatch(/goes to the \*\*investigator\*\*, sent as the builder of the area/);
    expect(text).toMatch(/`reproduced` is that you saw it.*`ruledOut`.*a fact that cannot be found comes back `blocked`/);
  });
});

