/**
 * docs/loopwright/onboarding.md holds a reference of every `loop` command. It
 * lists what `--help` lists, and names nothing that does not exist.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runLoop } from '../loop/cli.mjs';
import { TYPES } from '../loop/lib/ledger/file.mjs';
import { callLoop, makeRepo } from './loop/support.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const doc = readFileSync(join(ROOT, 'docs/loopwright/onboarding.md'), 'utf8');
const ctx = { root: ROOT, home: ROOT, now: new Date(), stdin: () => '' };

/** The first word of each line that `--help` of a command lists. */
async function listed(argv) {
  const { out } = await runLoop(argv, ctx);
  return out.split('\n').flatMap((line) => /^ {2}(\S+) {2,}\S/.exec(line)?.[1] ?? []);
}

/** The headings of the reference that start with `prefix`: `### \`loop next\`` gives `next`. */
const headings = (level, prefix) => [...doc.matchAll(new RegExp(`^${level} \`loop ${prefix}([a-z-]+)\`$`, 'gm'))].map(([, name]) => name);

describe('the reference of the loop commands', () => {
  it('has a section for each command that --help lists, and for no other', async () => {
    const commands = await listed(['--help']);
    expect(commands).toContain('onboard');
    expect(headings('###', '').sort()).toEqual([...commands].sort());
  });

  it('has a section for each subcommand of onboard, and for no other', async () => {
    const subcommands = await listed(['onboard']);
    expect(subcommands).toContain('refresh');
    expect(headings('####', 'onboard ').sort()).toEqual([...subcommands].sort());
  });

  it('has a section for each event of ledger, and for no other', () => {
    expect(headings('####', 'ledger ').sort()).toEqual([...TYPES].sort());
  });

  it('names no command in its text that does not exist', async () => {
    const commands = await listed(['--help']);
    const named = [...doc.matchAll(/`loop ([a-z][a-z-]*)/g)].map(([, name]) => name);
    expect(named.filter((name) => !commands.includes(name))).toEqual([]);
  });

  it('says the exit codes under each heading of its own', () => {
    const sections = doc.slice(doc.indexOf('## The loop commands'), doc.indexOf('\n## Limits')).split(/^#{3,4} `loop /m).slice(1);
    expect(sections.length).toBeGreaterThan(20);
    expect(sections.filter((section) => !/^Exit codes?: /m.test(section.split(/^#{3,4} /m)[0])).map((section) => section.split('`')[0])).toEqual([]);
  });
});

describe('the flags of the reference', () => {
  /** The flags that the usage of a command prints: what it says when it is used wrong, or not at all. */
  async function usageFlags(argv) {
    const root = makeRepo({ 'a.js': 'x' });
    const flags = new Set();
    for (const extra of [['--zz'], []]) {
      const { code, out } = await callLoop([...argv, ...extra], { root });
      if (code === 2) for (const [flag] of out.matchAll(/--[a-z][a-z-]*/g)) if (flag !== '--zz') flags.add(flag);
    }
    return [...flags].sort();
  }
  /** The flags that a part of the doc names, apart from its exit-code sentence: a flag named only there does not count as described. */
  const named = (text) => [...new Set(text.replace(/^Exit codes?: [\s\S]*?(?=\n\n|$(?![\s\S]))/m, '').match(/--[a-z][a-z-]*/g) ?? [])].sort();
  /** What is written under the heading `<level> loop <name>`, up to the next heading (with `children`, the next of its own level). */
  const section = (level, name, { children = false } = {}) => {
    const start = doc.indexOf(`${level} \`loop ${name}\`\n`);
    const rest = doc.slice(doc.indexOf('\n', start) + 1);
    const end = rest.search(new RegExp(`^${children ? '#{2,3}' : '#{2,4}'} `, 'm'));
    return end === -1 ? rest : rest.slice(0, end);
  };

  const leaves = ['survey', 'commands', 'shortcuts', 'brief', 'answer', 'status', 'next', 'paths', 'ready', 'pr-body', 'audit'];
  const onboards = ['status', 'start', 'answer', 'map', 'check', 'personas', 'refresh', 'add'];

  it.each(leaves)('names the flags of loop %s that its usage prints, and no other', async (name) => {
    expect(named(section('###', name))).toEqual(await usageFlags([name]));
  });

  it.each(onboards)('names the flags of loop onboard %s that its usage prints, and no other', async (name) => {
    expect(named(section('####', `onboard ${name}`))).toEqual(await usageFlags(['onboard', name]));
  });

  it('names no flag under loop onboard itself, which takes none', async () => {
    expect(named(section('###', 'onboard'))).toEqual([]);
  });

  it('names the flags of loop ledger that its usage prints, and no other, in all of its events', async () => {
    expect(named(section('###', 'ledger', { children: true }))).toEqual(await usageFlags(['ledger']));
  });
});

describe('the upgrade steps', () => {
  const removed = [...doc.matchAll(/^rm (?:.*\\\n)*.*/gm)].flatMap(([block]) => block.replace(/\\\n/g, ' ').split(/\s+/).slice(1).filter((word) => !word.startsWith('-')));

  it('remove files that the installer ships now, so that the new ones take their place', () => {
    expect(removed.length).toBeGreaterThan(5);
    expect(removed.filter((path) => !existsSync(join(ROOT, path)))).toEqual([]);
  });

  it('from v0.5.0 remove every skill that cannot record an approval, and the old copy of this page', () => {
    const steps = doc.split('## Upgrading from v0.5.0')[1].split('\n## ')[0];
    for (const path of ['.claude/skills/grill-rfc', '.claude/skills/execute-issue', '.claude/skills/babysit-pr', 'docs/loopwright/onboarding.md']) {
      expect(steps.split('```')[1]).toContain(path);
    }
  });
});

describe('the section of loop worker', () => {
  const section = doc.split('### `loop worker`')[1].split('\n## ')[0].replace(/\s+/g, ' ');

  it('no longer says that subagents are the default, names the order and the detection', () => {
    expect(section).not.toMatch(/which is the default/);
    expect(section).toContain('AGENTOP_MANAGED_ID');
    expect(section).toMatch(/flag, then the user file, then a session that Agentistics opened, then subagents/);
  });
});
