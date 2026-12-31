/**
 * What loopwright ships to a host (the agents, the skills and the CLAUDE.md
 * section, as install.sh copies them) holds the method and no fact about the
 * host or its language. The facts come from `loop commands`, `loop shortcuts`
 * and, later, the personas.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SHORTCUTS } from '../scripts/lib/shortcuts.mjs';
import { KINDS, hostFacts } from './host-facts.mjs';
import { SAMPLES } from './host-samples.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const SECTION = '.loopwright/claude-md-section.md';
const NO_GATE = '.loopwright/claude-md-section.no-gate.md';
// The words that the CLI puts around the list of areas in CLAUDE.md: it ships with loop/, so it is read too.
const AREAS = '.loopwright/loop/templates/areas-section.md';
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

/** The same set install.sh copies: all of .claude, and the section. */
const SHIPPED = [
  ...['.claude/agents', '.claude/skills'].flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true })
      .filter((path) => path.endsWith('.md'))
      .map((path) => `${dir}/${path}`),
  ),
  SECTION,
  NO_GATE,
  AREAS,
];

describe('what install.sh ships', () => {
  it('still copies all of .claude and the section, which is what SHIPPED mirrors', () => {
    const installer = read('install.sh');
    expect(installer).toMatch(/find \.claude\/agents \.claude\/skills\b/);
    expect(installer).toContain('claude-md-section.md');
    expect(installer).toContain('claude-md-section.no-gate.md');
    expect(installer).toMatch(/for dir in scripts loop/);
    expect(SHIPPED).toEqual(expect.arrayContaining(['.claude/agents/coder.md', '.claude/skills/execute-issue/SKILL.md', SECTION, AREAS]));
  });
});

describe('a shipped agent or skill', () => {
  it.each(SHIPPED)('%s states no fact about a host or a language', (path) => {
    expect(hostFacts(path, read(path))).toEqual([]);
  });
});

describe('the detector of host facts', () => {
  it('has a sample for every kind, and no sample for a kind that is gone', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(KINDS.map(({ kind }) => kind).sort());
  });

  it.each(Object.entries(SAMPLES).flatMap(([kind, samples]) => samples.map((sample) => [kind, sample])))('is caught as %s: %s', (kind, sample) => {
    expect(hostFacts('a.md', `fine\n${sample}`).filter((found) => found.endsWith(`(${kind})`))).not.toEqual([]);
  });

  it.each([
    'It is a good fit for this area, and the fitting is done.',
    'Cargo is what a ship carries; yarn is thread; a bun is bread.',
    'Make sure it is a plan: make the change, then go on.',
    'A test that cannot fail is not an assertion. Skip nothing; only then is it done.',
    'Go through the step, then run the checks.',
  ])('is not caught for plain English: %s', (line) => {
    expect(hostFacts('a.md', line)).toEqual([]);
  });

  it('is caught with the file, the line and the word', () => {
    expect(hostFacts('a.md', 'fine\nRun npm run lint, then fix it.\nfine')).toEqual(['a.md:2: npm run (package manager or script)']);
  });

  it.each([
    ['npx vitest', 'npx vitest run', 'npx'],
    ['a focused test', 'it.only(name, fn)', '.only'],
    ['a skipped test in Go', 'call t.Skip(reason)', 't.Skip'],
    ['a type escape', 'cast it as any', 'as any'],
    ['a Python suppression', 'x = f()  # type: ignore', '# type: ignore'],
    ['a path', 'in src/foo.ts', 'src/foo.ts'],
    ['a rule of the codebase', 'money is integer cents', 'money'],
  ])('is caught for %s, by the word that does it', (_, line, word) => {
    expect(hostFacts('a.md', line).join('\n')).toContain(`: ${word}`);
  });

  it.each([
    'node .loopwright/scripts/run-report.mjs --all',
    'node .loopwright/loop/cli.mjs shortcuts',
    'A new clone needs `npm ci --prefix .loopwright` once.',
    'Run git push and gh pr create. Read docs/specs/issue-<N>.md and docs/loopwright/principles.md.',
    '`verdict.local` and `audit.ignore` in .loopwright/config.json, and the collectors.',
  ])('may use what the engine itself needs: %s', (line) => {
    expect(hostFacts('a.md', line)).toEqual([]);
  });
});

describe('the docs that a shipped file points at', () => {
  it('all exist', () => {
    const docs = SHIPPED.flatMap((path) => read(path).match(/\bdocs\/[\w/-]+\.md/g) ?? []);
    expect(docs).toContain('docs/loopwright/quality-gate.md');
    expect(docs.filter((doc) => !existsSync(join(ROOT, doc)))).toEqual([]);
  });
});

/** The bullets, one line each, that follow the line which says "seven acts". */
function actsListed(text) {
  const lines = text.split('\n').map((line) => line.trim());
  const rest = lines.slice(lines.findIndex((line) => /seven acts/i.test(line)) + 1);
  const bullets = rest.slice(Math.max(rest.findIndex((line) => line.startsWith('- ')), 0));
  const end = bullets.findIndex((line) => !line.startsWith('- '));
  return end < 0 ? bullets : bullets.slice(0, end);
}

describe('the seven acts', () => {
  const words = Object.values(SHORTCUTS).map(({ act }) => act.split(',')[0].toLowerCase());

  it.each(['.claude/agents/coder.md', '.claude/agents/reviewer.md', SECTION, NO_GATE])('are named in %s, all of them in the gate order and nothing else among them', (path) => {
    const listed = actsListed(read(path)).map((line) => line.slice(2).toLowerCase());
    expect(listed.map((line, index) => line.startsWith(words[index]))).toEqual(words.map(() => true));
    expect(listed).toHaveLength(words.length);
  });
});

describe('the section for a repo with no gate', () => {
  const noGate = () => read(NO_GATE).replace(/\s+/g, ' ');

  it('lists the seven acts in the words of the usual section', () => {
    expect(actsListed(read(NO_GATE))).toEqual(actsListed(read(SECTION)));
  });

  it('says what to do when the loop knows no command and no spelling, and names no hook that is not there', () => {
    expect(noGate()).toMatch(/no command is known.*never one from habit/);
    expect(noGate()).toMatch(/no spelling is known.*go by the acts/i);
    expect(noGate()).not.toContain('--no-verify');
  });

  it('says that there is no verdict, and that no verdict is not a green one', () => {
    expect(noGate()).toMatch(/no verdict is not a green one/);
    expect(noGate()).toMatch(/every PR stays a draft/i);
  });
});

describe('the method that every shipped agent holds', () => {
  it.each(['coder', 'planner', 'reviewer', 'investigator'])('%s lets the method win over a persona, and never opens another agent', (name) => {
    const text = read(`.claude/agents/${name}.md`).replace(/\s+/g, ' ');
    expect(text).toMatch(/method wins/);
    expect(text).toMatch(/never opens? or ends? another agent/i);
  });

  it.each(['coder', 'planner', 'reviewer'])('%s says what to do when loop commands knows no command', (name) => {
    expect(read(`.claude/agents/${name}.md`).replace(/\s+/g, ' ')).toMatch(/no command is known.*(?:never one from habit|never write a guess)/);
  });
});

describe('a coder with no command to run the test with', () => {
  it('stops and asks, and commits nothing that was not run', () => {
    expect(read('.claude/agents/coder.md').replace(/\s+/g, ' ')).toMatch(/stop and ask for it: never commit code that nothing ran/);
  });
});

describe('the section in this repo', () => {
  it('is the same as the one the installer writes into a host', () => {
    expect(read('CLAUDE.md')).toContain(`<!-- loopwright:start -->\n${read(SECTION)}<!-- loopwright:end -->`);
  });
});
