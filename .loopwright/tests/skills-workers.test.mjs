/** A1: /execute-issue and /babysit-pr name one opening step with the two openers behind it, and no other line says worker or Agentistics. */
import { describe, it, expect } from 'vitest';
import { AGENTS, SKILLS, callsIn, flat, read } from './skills-support.mjs';
import { problemsOfCall, statesOf, usageOf } from './workers-support.mjs';

const [EXECUTE, BABYSIT] = ['execute-issue', 'babysit-pr'].map((name) => `.claude/skills/${name}/SKILL.md`);
const section = (n) => read(EXECUTE).split(/^## /m).find((part) => part.startsWith(`${n}.`)).replace(/\s+/g, ' ');
const PART = /^### Open the agent\n[\s\S]*?(?=^## )/m;

/** The lines of a skill that say worker, and the lines of the places that may: the opening part, and the paragraphs of the start line. */
function workerLines(file) {
  const text = read(file);
  const allowed = [PART.exec(text)?.[0] ?? '', ...text.split(/\n\s*\n/).filter((paragraph) => paragraph.includes('worker check'))].join('\n');
  // The flag `--workers` is an argument of the skill, so a line may name it anywhere: only another word of worker is an opener.
  const said = (lines) => lines.split('\n').filter((line) => /worker/i.test(line.replaceAll('--workers', '')));
  return { all: said(text), outside: said(text).filter((line) => !allowed.includes(line)) };
}
// A flag shown as `[--flag <value>]` is optional: the call is checked without it.
const withoutOptional = (words) => words.join(' ').replace(/\s*\[--[a-z]+ <[^>]+>\]/g, '').split(' ');
const workerCalls = SKILLS.flatMap((file) => callsIn(read(file)).filter(({ command }) => command === 'worker').map(({ words }) => ({ file, words: withoutOptional(words.slice(1)) })));

describe('the opening step of the skills (A1)', () => {
  it('is one part of section 4 of /execute-issue, and the only place with the openers', () => {
    expect(PART.test(read(EXECUTE))).toBe(true);
    expect(workerLines(EXECUTE).all.length).toBeGreaterThan(5);
    expect(workerLines(EXECUTE).outside).toEqual([]);
  });

  it('is named in /babysit-pr only by the start line, which points at it', () => {
    expect(workerLines(BABYSIT).all.length).toBeGreaterThan(0);
    expect(workerLines(BABYSIT).outside).toEqual([]);
    expect(flat(BABYSIT)).toMatch(/Every agent below is opened as section 4 of `\/execute-issue` says/);
    expect(flat(BABYSIT)).toMatch(/dispatch \(and open, section 4 of `\/execute-issue`\) a fresh \*\*reviewer\*\*/);
  });

  it.each(['open', 'status', 'wait', 'ask', 'end', 'close'])('has one call of `worker %s`', (sub) => {
    expect(workerCalls.filter(({ words }) => words[0] === sub).map(({ file }) => file)).toEqual([EXECUTE]);
  });

  it('has `worker check` at the start of both skills, once each', () => {
    expect(workerCalls.filter(({ words }) => words[0] === 'check').map(({ file }) => file).sort()).toEqual([BABYSIT, EXECUTE]);
  });

  it('says no word of Agentistics, in any skill or agent', () => {
    expect([...SKILLS, ...AGENTS].filter((file) => /agentistics|agentop|agentask/i.test(read(file)))).toEqual([]);
  });

  it('is where every other place that opens an agent points: the planner, the coders and the reviewers', () => {
    expect(section(6)).toMatch(/Dispatch the \*\*planner\*\*, and open it \(section 4\)/);
    expect(section(7)).toMatch(/dispatch and open \(section 4\) a fresh \*\*coder\*\*/);
    expect(section(8)).toMatch(/Dispatch and open \(section 4\) one \*\*reviewer\*\* per area/);
    expect(section(4)).toMatch(/Open the agent, below/);
  });
});

describe('the openers of section 4', () => {
  const part = (PART.exec(read(EXECUTE))?.[0] ?? '').replace(/\s+/g, ' ');

  it('keep the subagent as it was, and tell the person the line of `worker check` at the start', () => {
    expect(part).toMatch(/\*\*Subagent\*\*: open the generic agent of the role.*never paste the text/);
    expect(flat(EXECUTE)).toMatch(/Then tell the person the lines that say which tracker is in use and who opens the agents.*Exit 1: say what it printed and stop; never change the opener yourself/);
  });

  it('say what the worker does: the coordinator leads, no room waits, a person is never answered for, and a ruling is told', () => {
    expect(part).toMatch(/the coordinator plays every lead/);
    expect(part).toMatch(/Exit 1: its `REFUSED` line says why, and the person is told at once\. Only for no room \(`no room for`\) the dispatch waits: go on with what runs, and open it again after the next answer/);
    expect(part).toMatch(/`needs-person`: tell the person which window, never answer for them/);
    expect(part).toMatch(/`toldByPerson` in an answer is a ruling; one that changes a criterion goes on as section 2 says of a ruling/);
  });

  it('records the answer with `ledger return` in the task\'s worktree, for both', () => {
    expect(part).toMatch(/Recording, in the task's worktree: .*ledger return --rfc <RFC> --dispatch <id> --input <message file>/);
  });
});

describe('the calls of `worker` in the skills', () => {
  it('are found, and each is a subcommand with its positionals and flags, as its usage line says', async () => {
    const usage = await usageOf();
    expect(workerCalls.length).toBeGreaterThan(5);
    expect(workerCalls.flatMap(({ file, words }) => problemsOfCall(words, usage).map((problem) => `${file}: worker ${words.join(' ')}: ${problem}`))).toEqual([]);
  });

  it('is found wrong when a call lacks its flag, has a stray word, or uses a flag it does not take', async () => {
    const usage = { open: { positionals: 1, flags: new Map([['rfc', { required: true, value: true }]]) } };
    expect(problemsOfCall(['open', '<id>', '--rfc', '<RFC>'], usage)).toEqual([]);
    expect(problemsOfCall(['open', '<id>'], usage)).toEqual(['lacks --rfc']);
    expect(problemsOfCall(['open', '--rfc', '<RFC>'], usage)).toEqual(['takes 1 positional, has 0']);
    expect(problemsOfCall(['open', '<id>', '--rfc', '<RFC>', '--force'], usage)).toEqual(['--force is not a flag of worker open']);
    expect(problemsOfCall(['nope'], usage)).toEqual(['no subcommand "nope"']);
  });

  it('name each state that `wait` can come back with, except those that it waits through', async () => {
    const states = (await statesOf()).filter((state) => !['working', 'unknown'].includes(state));
    expect(states.length).toBe(5);
    expect(states.filter((state) => !(PART.exec(read(EXECUTE))?.[0] ?? '').includes(`\`${state}\``))).toEqual([]);
  });
});
