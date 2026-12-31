/** The agent that finds a cause before anybody fixes: what it may do, and the steps of its method. */
import { describe, it, expect } from 'vitest';
import { flat, read } from './skills-support.mjs';

const FILE = '.claude/agents/investigator.md';
const head = () => read(FILE).split('---')[1];

describe('the investigator agent', () => {
  it('has the model of its role and no tool that writes', () => {
    expect(head()).toMatch(/^name: investigator$/m);
    expect(head()).toMatch(/^model: opus$/m);
    const tools = head().match(/^tools: (.*)$/m)[1].split(/,\s*/);
    expect(tools).toEqual(['Read', 'Grep', 'Glob', 'Bash']);
  });

  it('says that it writes nothing in the repo, and that a scratch file goes outside it', () => {
    expect(flat(FILE)).toMatch(/write nothing in the repo/);
    expect(flat(FILE)).toMatch(/scratch file.*outside the repo/);
  });

  it('removes what a reproduction leaves behind, untracked files too, so that git status is as it was', () => {
    expect(flat(FILE)).toMatch(/What a reproduction leaves behind, untracked files too, is removed.*`git status --short` is as it was before you answer/);
  });

  it('reproduces first, goes to the line or the event, and rules out the obvious alternative with a check', () => {
    const text = flat(FILE);
    expect(text.search(/Reproduce first/)).toBeGreaterThan(-1);
    expect(text.search(/Reproduce first/)).toBeLessThan(text.search(/Go from the symptom to the line or the event/));
    expect(text).toMatch(/obvious alternative.*with a check/);
  });

  it('comes back blocked, with what it waits for, when it cannot reproduce', () => {
    expect(flat(FILE)).toMatch(/cannot reproduce.*blocked.*waitsFor/);
  });

  it('says what it did not check, and answers in the one json block of its brief', () => {
    expect(flat(FILE)).toMatch(/notChecked/);
    expect(flat(FILE)).toMatch(/one json block/);
  });
});
