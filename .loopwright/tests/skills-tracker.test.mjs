/** The skills and the agents drive the tracker, and name none: every call of it exists as written (A1, A2). */
import { describe, it, expect } from 'vitest';
import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readdirSync } from 'node:fs';
import { AGENTS, ROOT, SKILLS, TRACKER_CLI, callsIn, flat, mentionsOf, read } from './skills-support.mjs';

const FILES = [...SKILLS, ...AGENTS];
const DIR = join(ROOT, '.loopwright/tracker/commands');
const NAMES = readdirSync(DIR).map((file) => file.replace(/\.mjs$/, ''));
const specs = Object.fromEntries(await Promise.all(NAMES.map(async (name) => [name, (await import(pathToFileURL(join(DIR, `${name}.mjs`)).href)).spec])));

/** What is wrong with a call, in words, or nothing: the command, its flags, its arguments and the flags it needs. */
export function wrongIn(words) {
  const [command, ...rest] = words;
  const spec = specs[command];
  if (spec === undefined) return `${command} is not a command of the tracker`;
  const defs = Object.fromEntries(Object.entries(spec.options).map(([key, { multiple }]) => [key, { type: 'string', multiple: Boolean(multiple) }]));
  let parsed;
  try {
    parsed = parseArgs({ args: rest, options: defs, strict: true, allowPositionals: true });
  } catch (error) {
    return error.message;
  }
  const missing = Object.entries(spec.options).filter(([key, { required }]) => required && parsed.values[key] === undefined).map(([key]) => `--${key}`);
  if (parsed.positionals.length !== spec.positionals.length) return `${command} takes ${spec.positionals.length} argument(s), the call has ${parsed.positionals.length}`;
  return missing.length > 0 ? `${command} needs ${missing.join(', ')}` : undefined;
}

const calls = FILES.flatMap((file) => callsIn(read(file), TRACKER_CLI).map(({ words }) => ({ file, words })));

describe('A1: what the skills and the agents never name', () => {
  it.each(FILES)('%s names no tracker, no board and no address', (file) => {
    expect(read(file)).not.toMatch(/gh issue|addSubIssue|graphql|agentistics|agentask|47291|localhost|https?:\/\//i);
  });
});

describe('A2: the calls of the tracker in the skills and the agents', () => {
  it('are found: every mention of the CLI is a call, and there are many', () => {
    expect(FILES.filter((file) => mentionsOf(read(file), 'tracker') !== callsIn(read(file), TRACKER_CLI).length)).toEqual([]);
    expect(calls.length).toBeGreaterThan(25);
  });

  it('name a command that exists, with the flags and the arguments that it takes', () => {
    expect(calls.map(({ file, words }) => [file, words.join(' '), wrongIn(words)]).filter(([, , wrong]) => wrong)).toEqual([]);
  });

  it.each([
    [['comment', '<N>', '--body', 'x.md'], /Unknown option '--body'/],
    [['frobnicate', '<N>'], /not a command/],
    [['show'], /takes 1 argument/],
    [['add-task', '<N>', '--title', 'x'], /needs --body-file/],
    [['trailer', '<N>', '<M>', '--base', 'main'], /takes 1 argument/],
  ])('refuse %j, so that the check can fail', (words, why) => {
    expect(wrongIn(words)).toMatch(why);
  });

  it.each(['show', 'text', 'comment', 'write', 'add-task', 'create-rfc', 'start', 'renew', 'release', 'trailer', 'pr', 'block', 'finish', 'reconcile', 'which'])('use %s', (command) => {
    expect(calls.some(({ words }) => words[0] === command)).toBe(true);
  });
});

describe('what each skill asks first', () => {
  it.each(['grill-rfc', 'execute-issue', 'babysit-pr'])('/%s asks which tracker is in use, and says exit 3', (name) => {
    const text = read(`.claude/skills/${name}/SKILL.md`);
    expect(callsIn(text, TRACKER_CLI)[0].words).toEqual(['which']);
    expect(flat(`.claude/skills/${name}/SKILL.md`)).toMatch(/tracker could not be asked/);
  });
});
