/**
 * /onboard is text that drives the loop CLI, so what can be held mechanically
 * is held here: every command it names exists and takes the flags it uses, it
 * starts from `status`, its two agents cannot write, and the skills that need
 * a map ask for it first.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { QUESTIONS } from '../loop/lib/answers.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const LOOP = join(ROOT, '.loopwright/loop');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (path) => read(path).replace(/\s+/g, ' ');

const SKILL = '.claude/skills/onboard/SKILL.md';
const [MAPPER, WRITER] = ['area-mapper', 'persona-writer'].map((name) => `.claude/agents/${name}.md`);
const CALL = /node \.loopwright\/loop\/cli\.mjs ([^\n`|]*)/g;

/** `{ command, sub, words }` for every call of the CLI in the text. */
const callsIn = (text) => [...text.matchAll(CALL)].map(([, rest]) => {
  const words = rest.trim().split(/\s+/);
  const [command, second] = words;
  return { command, sub: command === 'onboard' && second && !second.startsWith('-') ? second : null, words };
});

const front = (path) => Object.fromEntries(read(path).split('---')[1].trim().split('\n').map((line) => line.split(/:\s*/, 2)));

describe('the commands of /onboard', () => {
  const calls = callsIn(read(SKILL));
  const onboard = calls.filter(({ command }) => command === 'onboard');

  it('are many, and each names a command that exists', () => {
    expect(calls.length).toBeGreaterThan(8);
    const commands = readdirSync(join(LOOP, 'commands')).map((file) => file.replace(/\.mjs$/, ''));
    expect(calls.filter(({ command }) => !commands.includes(command)).map(({ words }) => words.join(' '))).toEqual([]);
  });

  it('name an onboard subcommand that exists, and use only the flags it takes', () => {
    const io = readFileSync(join(LOOP, 'lib/onboard-io.mjs'), 'utf8');
    expect(onboard.map(({ sub }) => sub)).toEqual(expect.arrayContaining(['status', 'start', 'answer', 'map', 'personas', 'check']));
    for (const { sub, words } of onboard) {
      const file = join(LOOP, 'lib/onboard', `${sub}.mjs`);
      expect(existsSync(file), `no subcommand ${sub}`).toBe(true);
      const source = readFileSync(file, 'utf8') + io;
      expect(words.filter((word) => word.startsWith('--') && !source.includes(word))).toEqual([]);
    }
  });

  it('give `answer` a key that is a question of the interview', () => {
    const keys = onboard.filter(({ sub }) => sub === 'answer').map(({ words }) => words[2]).filter((key) => key && !key.startsWith('<'));
    expect(keys.filter((key) => !QUESTIONS.some((question) => question.key === key))).toEqual([]);
  });

  it('start from `status --json`, which is the whole of resuming', () => {
    expect(calls[0].words.join(' ')).toBe('onboard status --json');
    expect(flat(SKILL)).toMatch(/does the phase that `next` names/);
  });
});

describe('the way /onboard goes', () => {
  const text = flat(SKILL);

  it('is on a branch of its own cut from the default branch that it reads, one commit per phase, one PR at the end', () => {
    expect(text).toMatch(/chore\/onboarding/);
    expect(text).toMatch(/defaultBranchRef/);
    expect(text).toMatch(/one commit per phase/i);
    expect(text).toMatch(/dirty tree is a stop/i);
    expect(text).toMatch(/gh pr create/);
  });

  it('never writes a file of onboarding by hand, nor the gate', () => {
    expect(text).toMatch(/never edits `map\.yml`, `onboarding\.yml` or a persona/);
    expect(text).toMatch(/never writes to `\.loopwright\/config\.json`, the baseline/);
  });

  it('asks one question at a time, with the proposed answer and where it came from, and saves before it asks the next', () => {
    expect(text).toMatch(/one question at a time/i);
    expect(text).toMatch(/proposed answer.*where it came from/i);
    expect(text).toMatch(/saves each answer before it asks the next/i);
  });

  it('shows a red test with its last lines, and takes the reason from the person only', () => {
    expect(text).toMatch(/last lines/);
    expect(text).toMatch(/never invents a reason/);
  });
});

describe('the agents that /onboard dispatches', () => {
  const text = flat(SKILL);

  it('go back to the mapper of that area only, twice at most, then the area is reported as not mapped', () => {
    expect(text).toMatch(/same area's mapper.*REFUSED/);
    expect(text).toMatch(/at most twice/);
    expect(text).toMatch(/not mapped/);
    expect(text).toMatch(/never dispatches an area that `status` does not list as missing/);
  });

  it('keep the builder persona from the writer of the reviewer', () => {
    expect(text).toMatch(/not to open the builder persona/);
  });

  it('are told to answer with the JSON that the CLI takes, which is passed on and never edited', () => {
    expect(text).toMatch(/passes the JSON on as it is/);
  });
});

describe('the PR body that /onboard asks for', () => {
  it.each(['Areas', 'Who is who', 'Rules and their evidence', 'Red today', 'Nobody checked', 'Read the personas'])('has the part %s', (part) => {
    expect(flat(SKILL)).toContain(part);
  });
});

describe.each([MAPPER, WRITER])('%s', (path) => {
  it('cannot write: its tools are read-only, and the file says so', () => {
    expect(front(path).tools).toBe('Read, Grep, Glob');
    expect(read(path)).toMatch(/read-only/i);
  });

  it('lets the method win, and never opens or ends another agent', () => {
    expect(flat(path)).toMatch(/never opens? or ends? another agent/i);
  });

  it('comes back with one JSON object', () => {
    expect(flat(path)).toMatch(/one JSON object/);
  });
});

describe('the two agents', () => {
  it('map on sonnet and write on opus', () => {
    expect(front(MAPPER).model).toBe('sonnet');
    expect(front(WRITER).model).toBe('opus');
  });

  it('the writer of a reviewer does not open the builder persona, and takes the example as another repo', () => {
    expect(flat(WRITER)).toMatch(/never open the builder persona/i);
    expect(flat(WRITER)).toMatch(/another repo/);
  });
});

describe('the guard of /grill-rfc and /execute-issue', () => {
  it.each(['grill-rfc', 'execute-issue'])('%s asks `loop onboard status` before anything else, and starts /onboard when it is not complete', (name) => {
    const text = read(`.claude/skills/${name}/SKILL.md`);
    const guard = text.indexOf('onboard status');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(text.indexOf('## 1.'));
    const section = text.slice(text.indexOf('## 0.'), text.indexOf('## 1.')).replace(/\s+/g, ' ');
    expect(section).toMatch(/exits? 1.*\/onboard/i);
    expect(section).toMatch(/exits? 2.*stop/i);
  });

  it('is not asked of /babysit-pr', () => {
    expect(read('.claude/skills/babysit-pr/SKILL.md')).not.toContain('onboard');
  });
});
