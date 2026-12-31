/**
 * The skills and the agents are text that drives the loop CLI, so what can be
 * held mechanically is held here, for all of them: every call names a command,
 * a subcommand and flags that exist, and the old ledger folder and the old
 * question about parallel work are nowhere.
 */
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { QUESTIONS } from '../loop/lib/answers.mjs';
import { TYPES } from '../loop/lib/ledger/file.mjs';
import { AGENTS, COMMANDS, LOOP, ROOT, SKILLS, callsIn, flat, read, sourceOf } from './skills-support.mjs';

const FILES = [...SKILLS, ...AGENTS];
const calls = FILES.flatMap((file) => callsIn(read(file)).map((call) => ({ file, ...call })));
const shown = ({ file, words }) => `${file}: ${words.join(' ')}`;

describe('the calls of the loop CLI in the skills and the agents', () => {
  it('are many, and each names a command that exists', () => {
    expect(calls.length).toBeGreaterThan(30);
    expect(calls.filter(({ command }) => !COMMANDS.includes(command)).map(shown)).toEqual([]);
  });

  it('use only the flags that their command, or its helpers, know', () => {
    const lost = calls.flatMap((call) => {
      const source = sourceOf(call.command, call.sub);
      return call.words.filter((word) => word.startsWith('--') && !source.includes(word)).map((word) => `${shown(call)} (${word})`);
    });
    expect(lost).toEqual([]);
  });

  it('name an onboard subcommand that exists, and a ledger event that the ledger takes', () => {
    const onboard = calls.filter(({ command }) => command === 'onboard');
    const ledger = calls.filter(({ command }) => command === 'ledger');
    expect(onboard.filter(({ sub }) => sub !== null && !existsSync(join(LOOP, 'lib/onboard', `${sub}.mjs`))).map(shown)).toEqual([]);
    expect(ledger.length).toBeGreaterThan(2);
    expect(ledger.filter(({ sub }) => !TYPES.includes(sub)).map(shown)).toEqual([]);
  });

  it('give `onboard answer` a key that is a question of the interview', () => {
    const keys = calls.filter(({ sub }) => sub === 'answer').map(({ words }) => words[2]).filter((key) => key && !key.startsWith('<'));
    expect(keys.filter((key) => !QUESTIONS.some((question) => question.key === key))).toEqual([]);
  });

  it('name, when they are mentioned in prose as `ledger <event>`, an event that the ledger takes', () => {
    const named = FILES.flatMap((file) => [...read(file).matchAll(/`ledger ([a-z]+)`/g)].map(([, event]) => `${file}: ${event}`));
    expect(named.filter((one) => !TYPES.includes(one.split(': ')[1]))).toEqual([]);
  });

  it('are written whole: no shorthand that an agent would have to expand', () => {
    expect(FILES.filter((file) => /`loop [a-z]/.test(read(file)))).toEqual([]);
  });
});

describe('what an old install left behind', () => {
  const DOCS = ['README.md', ...['loop-harness', 'principles', 'quality-gate'].map((name) => `docs/loopwright/${name}.md`)];

  it.each([...FILES, ...DOCS])('%s has neither the old ledger folder nor the old question', (file) => {
    expect(read(file)).not.toContain('loop-ledgers');
    expect(flat(file)).not.toMatch(/parallelize|parallel or sequential|\bsequentially\b|asks? the (?:user|author|person) .{0,40}parallel/i);
  });

  it('is looked for in files that exist', () => {
    expect(existsSync(join(ROOT, 'README.md'))).toBe(true);
  });
});
