/**
 * What the skills show as an example has to be what the command takes: each JSON block goes through the
 * real checker of its command, each list of keys is the body of its event, and each flag is one that its
 * command, or its event, accepts, which the command's own parser says.
 */
import { describe, it, expect } from 'vitest';
import { checkBrief } from '../loop/lib/brief.mjs';
import { BODIES } from '../loop/lib/ledger/events.mjs';
import { MAP, TRACKED, problemsOf } from './loop/brief-support.mjs';
import { callLoop, makeRepo } from './loop/support.mjs';
import { SKILLS, callsIn, flat, read } from './skills-support.mjs';

// The skills of the loop: /onboard and its agents have JSON of their own, which `onboard` checks.
const FILES = SKILLS.filter((file) => !file.includes('/onboard/'));
const BLOCK = /^```json\n([\s\S]*?)^```/gm;
// What a placeholder of a skill stands for, so that the example is a real one.
const fill = (text) => text.replaceAll('<N>', '61').replaceAll('<branch>', 'main').replaceAll('"..."', '"Something that says something."');
const examples = FILES.flatMap((file) => [...read(file).matchAll(BLOCK)].map(([, body]) => ({ file, value: JSON.parse(fill(body)) })));
const CHECKERS = {
  brief: (value) => problemsOf(checkBrief(value, { map: MAP, tracked: [...TRACKED, 'docs/specs/issue-61.md'] })),
  tasks: (value) => BODIES.tasks(value, 'input').errors,
};
const kindOf = ({ value }) => (value.role ? 'brief' : value.tasks ? 'tasks' : null);

describe('the JSON examples of the skills', () => {
  it('are found, and each is a brief or a set of tasks', () => {
    expect(examples.length).toBeGreaterThan(2);
    expect(examples.filter((one) => kindOf(one) === null).map(({ file }) => file)).toEqual([]);
  });

  it.each(examples.map((one, at) => [`${one.file} #${at}`, one]))('%s is taken by the checker of its command', (_, one) => {
    expect(CHECKERS[kindOf(one)](one.value)).toEqual([]);
  });

  it.each(examples.map((one, at) => [`${one.file} #${at}`, one]))('%s is refused when a key is wrong', (_, one) => {
    const wrong = { ...one.value, wrongKey: 1 };
    expect(CHECKERS[kindOf(one)](wrong).join('\n')).toContain('wrongKey');
    const { title, ...without } = one.value.tasks ? one.value.tasks[0] : one.value;
    expect(CHECKERS[kindOf(one)](one.value.tasks ? { ...one.value, tasks: [without] } : without).join('\n')).toContain('title');
    expect(title).toBeDefined();
  });
});

describe('the lists of keys of the skills', () => {
  const found = FILES.flatMap((file) => {
    const text = flat(file);
    return [...text.matchAll(/\{ ((?:"\w+"(?:, )?)+) \}/g)].map((hit) => ({
      file, keys: [...hit[1].matchAll(/"(\w+)"/g)].map(([, key]) => key),
      event: [...text.slice(0, hit.index).matchAll(/ledger (tasks|approval|ruling|force|merged|closed)\b/g)].at(-1)?.[1],
    }));
  });

  it('are many, and each follows the event that it is the body of', () => {
    expect(found.length).toBeGreaterThan(4);
    expect(found.filter(({ event }) => event === undefined)).toEqual([]);
  });

  it.each(found.map((one) => [`${one.file}: ${one.event} ${one.keys.join(' ')}`, one]))('%s has the fields of the body: no more and no less', (_, { keys, event }) => {
    const said = BODIES[event](Object.fromEntries(keys.map((key) => [key, 'x'])), 'input').errors;
    expect(said.filter((one) => /unknown field|is missing/.test(one))).toEqual([]);
  });
});

describe('the flags of the calls', () => {
  // The commands whose parser refuses what it does not take, and says so with its own usage line.
  const CHECKED = ['ledger', 'paths', 'next', 'ready', 'pr-body', 'status', 'brief'];
  const VALUE = { '--rfc': '12', '--task': '61', '--dispatch': 'd1', '--input': '-' };
  const root = makeRepo();

  async function parsed(words) {
    const [command, ...rest] = words.join(' ').replace(/<[^>]*>/g, 'P').split(/\s+/);
    const argv = rest.map((word, at) => VALUE[rest[at - 1]] ?? (word === 'P' ? 'x' : word));
    const result = await callLoop([command, ...argv], { root });
    return !(result.code === 2 && result.out.startsWith(`loop ${command}`));
  }

  const calls = FILES.flatMap((file) => callsIn(read(file)).filter(({ command }) => CHECKED.includes(command)).map((call) => ({ file, ...call })));

  it('are many, and every call that a skill makes is taken by the parser of its command, for its event', async () => {
    expect(calls.length).toBeGreaterThan(15);
    const refused = [];
    for (const { file, words } of calls) if (!(await parsed(words))) refused.push(`${file}: ${words.join(' ')}`);
    expect(refused).toEqual([]);
  });

  it('are refused by that parser when they belong to another event, so that the check can see', async () => {
    expect(await parsed(['ledger', 'tasks', '--rfc', '1', '--input', '-', '--reason', 'x'])).toBe(false);
    expect(await parsed(['ledger', 'dispatch', '--rfc', '1', '--input', '-', '--dispatch', 'd1'])).toBe(false);
    expect(await parsed(['ledger', 'return', '--rfc', '1', '--input', '-'])).toBe(false);
    expect(await parsed(['ledger', 'dispatch', '--rfc', '1', '--input', '-', '--reason', 'x'])).toBe(true);
    expect(await parsed(['paths', '--rfc', '1', '--task', '1', '--diff', '--wide'])).toBe(false);
  });
});
