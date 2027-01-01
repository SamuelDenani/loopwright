/** /babysit-pr audits an RFC at its end, and the skills record the files of a merge. */
import { describe, it, expect } from 'vitest';
import { callsIn, flat, read } from './skills-support.mjs';

const [EXECUTE, BABYSIT] = ['execute-issue', 'babysit-pr'].map((name) => `.claude/skills/${name}/SKILL.md`);
const rule = (n) => read(BABYSIT).split(/^\d\. \*\*/m)[n].replace(/\s+/g, ' ');
const FILES = /gh api repos\/<owner>\/<repo>\/pulls\/<pr>\/files --paginate --jq '\.\[\] \| \.filename, \(\.previous_filename \/\/ empty\)'/;

describe('/babysit-pr at the end of an RFC', () => {
  it('runs `audit --rfc` once, when the last task of the RFC is merged or closed', () => {
    expect(callsIn(read(BABYSIT)).filter(({ words }) => words.slice(0, 2).join(' ') === 'audit --rfc')).toHaveLength(1);
    expect(rule(1)).toMatch(/last task.*every task merged or closed.*audit --rfc <RFC>/);
  });

  it('puts what it says in the report, and neither blocks on it nor fixes by itself', () => {
    expect(rule(1)).toMatch(/lines in the report to the person/);
    expect(rule(1)).toMatch(/never blocks, and nothing in it is fixed here/);
  });
});

describe('the files of a merge', () => {
  it('are asked for in `ledger merged` by /babysit-pr, with the command that gives them as names', () => {
    expect(rule(1)).toContain('{ "task", "pr", "commit", "files" }');
    expect(rule(1)).toMatch(FILES);
  });

  it('say why that command: `gh pr view <pr> --repo <owner>/<repo> --json files` stops at 100 files and gives no old name of a rename', () => {
    expect(rule(1)).toMatch(/`gh pr view <pr> --repo <owner>\/<repo> --json files` stops at 100 files and has no old name of a rename/);
  });

  it('are asked for by /execute-issue too, where it records a merge that nobody watched', () => {
    expect(flat(EXECUTE).match(/`files` as \/babysit-pr rule 1/g)).toHaveLength(2);
  });
});

describe('the reviewer and the gaps of a persona', () => {
  const text = flat('.claude/agents/reviewer.md');

  it('says once when to name a gap: a fact that its persona lacked and that would have changed what it found', () => {
    expect(text.match(/personaGaps/g)).toHaveLength(1);
    expect(text).toMatch(/persona lacked a fact that would have changed what you found.*`personaGaps`.*`\{ "area", "what" \}`.*audit lists that persona for a refresh/);
  });
});

describe('the rules of #54 that the skills still say, and no command does', () => {
  it('/babysit-pr: a hash that a comment names gets no second one, the next round after a commit that is not the head, and the baseline is justified', () => {
    expect(flat(BABYSIT)).toContain('(a hash that a comment names gets no second one)');
    expect(flat(BABYSIT)).toContain('the next round starts after that commit, and there is none while it is the head.');
    expect(flat(BABYSIT)).toMatch(/A PR that regenerates it \w+ justify it in the description/);
  });

  it('/execute-issue: a wave runs without asking the person, and no PR for a branch is `[]`', () => {
    expect(flat(EXECUTE)).toContain('A wave runs without asking the person anything.');
    expect(flat(EXECUTE)).toContain('(`[]` is no PR yet)');
  });
});
