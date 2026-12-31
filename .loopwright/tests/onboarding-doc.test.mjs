/**
 * docs/loopwright/onboarding.md holds a reference of every `loop` command. It
 * lists what `--help` lists, and names nothing that does not exist.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runLoop } from '../loop/cli.mjs';
import { TYPES } from '../loop/lib/ledger/file.mjs';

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

  it('says the exit codes of each command', () => {
    const sections = doc.split(/^### `loop /m).slice(1);
    expect(sections.filter((section) => !/^Exit codes?: /m.test(section)).map((section) => section.split('`')[0])).toEqual([]);
  });
});

describe('the upgrade steps', () => {
  const removed = [...doc.matchAll(/^rm (?:.*\\\n)*.*/gm)].flatMap(([block]) => block.replace(/\\\n/g, ' ').split(/\s+/).slice(1).filter((word) => !word.startsWith('-')));

  it('remove files that the installer ships now, so that the new ones take their place', () => {
    expect(removed.length).toBeGreaterThan(5);
    expect(removed.filter((path) => !existsSync(join(ROOT, path)))).toEqual([]);
  });
});
