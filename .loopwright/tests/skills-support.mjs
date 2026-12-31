/** Shared by the tests of the shipped skills and agents: what they are, which calls of the loop CLI they make, and what each call may use. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');
export const LOOP = join(ROOT, '.loopwright/loop');
export const read = (path) => readFileSync(join(ROOT, path), 'utf8');
export const flat = (path) => read(path).replace(/\s+/g, ' ');

const names = (dir, keep) => readdirSync(join(ROOT, dir)).filter(keep);
export const SKILLS = names('.claude/skills', (name) => existsSync(join(ROOT, '.claude/skills', name, 'SKILL.md'))).map((name) => `.claude/skills/${name}/SKILL.md`);
export const AGENTS = names('.claude/agents', (name) => name.endsWith('.md')).map((name) => `.claude/agents/${name}`);
export const COMMANDS = names('.loopwright/loop/commands', (name) => name.endsWith('.mjs')).map((name) => name.replace(/\.mjs$/, ''));

const CALL = /node \.loopwright\/loop\/cli\.mjs ([^\n`|]*)/g;

/** `{ command, sub, words }` for every call of the CLI in the text. `sub` is the word after `onboard` or `ledger`. */
export const callsIn = (text) => [...text.matchAll(CALL)].map(([, rest]) => {
  const words = rest.trim().split(/\s+/);
  const [command, second] = words;
  const takesSub = ['onboard', 'ledger'].includes(command);
  return { command, sub: takesSub && second && !second.startsWith('-') ? second : null, words };
});

/** The text of a file of the loop and of every file that it imports, so that a flag read by a helper is found. */
export function closure(file, seen = new Set()) {
  if (seen.has(file) || !existsSync(file)) return '';
  seen.add(file);
  const text = readFileSync(file, 'utf8');
  const next = [...text.matchAll(/from '(\.[^']+)'/g)].map(([, path]) => resolve(dirname(file), path));
  return [text, ...next.map((path) => closure(path, seen))].join('\n');
}

/** The flags that a call of `command` (and of its subcommand `sub`) may use are those that its code knows. */
export function sourceOf(command, sub) {
  const own = join(LOOP, 'commands', `${command}.mjs`);
  const subFile = command === 'onboard' && sub ? join(LOOP, 'lib/onboard', `${sub}.mjs`) : null;
  return closure(own) + (subFile ? closure(subFile) : '');
}
