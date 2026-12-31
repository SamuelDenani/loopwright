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
import { AGENTS, COMMANDS, LOOP, ROOT, SKILLS, callsIn, flat, mentionsOf, read, sourceOf } from './skills-support.mjs';

const FILES = [...SKILLS, ...AGENTS];
const calls = FILES.flatMap((file) => callsIn(read(file)).map((call) => ({ file, ...call })));
const shown = ({ file, words }) => `${file}: ${words.join(' ')}`;

describe('the calls of the loop CLI in the skills and the agents', () => {
  it('are all found: every mention of the CLI is a call, whether it is on a line of a fence, continued with a backslash, or in a span of prose that wraps', () => {
    const missed = FILES.filter((file) => mentionsOf(read(file)) !== callsIn(read(file)).length);
    expect(missed).toEqual([]);
    expect(callsIn('```bash\nnode .loopwright/loop/cli.mjs ledger return \\\n  --rfc 1 --dispatch d1\n```').map(({ words }) => words)).toEqual([['ledger', 'return', '--rfc', '1', '--dispatch', 'd1']]);
    expect(callsIn('see `node .loopwright/loop/cli.mjs ledger merged --rfc 1\n--input f` now').map(({ words }) => words)).toEqual([['ledger', 'merged', '--rfc', '1', '--input', 'f']]);
  });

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

/** The question that the person used to be asked, in any wording and either order: a skill never asks it, since `next` decides. */
const OLD_QUESTION = [
  /parallelize|parallelise/i,
  /\b(?:asks?|asked|asking)\b[^.]{0,60}\b(?:parallel|concurrent\w*|sequential\w*|side by side|one after the other)/i,
  /\b(?:in parallel|parallel|concurrently|sequentially|side by side|one after the other)\b[^.]{0,30}\b(?:or|vs\.?|versus)\b[^.]{0,30}\b(?:in parallel|parallel|concurrently|sequentially|side by side|one after the other)\b/i,
];
const asksOld = (text) => OLD_QUESTION.some((one) => one.test(text));

describe('the old question about parallel work', () => {
  it.each([
    'Ask the author whether to parallelize.',
    'Ask the user: should the tasks run side by side or one after the other?',
    'Run them sequentially or in parallel?',
    'Do they go concurrently, or sequentially?',
    'One after the other or side by side, as you prefer.',
    'The person is asked whether they run concurrently.',
  ])('is caught: %s', (text) => {
    expect(asksOld(text)).toBe(true);
  });

  it.each([
    'The coordinator plays every lead, and the leads run side by side.',
    'A wave is what `next` says: tasks whose paths are apart run in parallel.',
    'The tasks of a wave run concurrently, under loop.maxParallel.',
    'The person is asked nothing.',
  ])('does not catch a text that says how the leads run: %s', (text) => {
    expect(asksOld(text)).toBe(false);
  });
});

describe('what an old install left behind', () => {
  const DOCS = ['README.md', ...['loop-harness', 'principles', 'quality-gate'].map((name) => `docs/loopwright/${name}.md`)];

  it('is looked for in every agent, with the wordings of the skills', () => {
    expect(AGENTS.length).toBeGreaterThan(6);
    expect([...FILES, ...DOCS]).toEqual(expect.arrayContaining(AGENTS));
    expect(AGENTS.filter((file) => asksOld(flat(file)))).toEqual([]);
    expect(asksOld('Ask the author whether the tasks go in parallel or one after the other.')).toBe(true);
  });

  it.each([...FILES, ...DOCS])('%s has neither the old ledger folder nor the old question', (file) => {
    expect(read(file)).not.toContain('loop-ledgers');
    expect(asksOld(flat(file))).toBe(false);
  });

  it('is looked for in files that exist', () => {
    expect(existsSync(join(ROOT, 'README.md'))).toBe(true);
  });
});
