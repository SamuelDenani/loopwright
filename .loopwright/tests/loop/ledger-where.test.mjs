import { describe, it, expect } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { callLoop, git, makeRepo } from './support.mjs';
import { RFC } from './ledger-support.mjs';

const RULING = { question: 'Which?', decision: 'This.', by: 'author', costIfWrong: 'A day.' };
const rule = (root, home) => callLoop(['ledger', 'ruling', '--rfc', String(RFC), '--input', '-'], { root, home, stdin: JSON.stringify(RULING) });
const fileIn = (home, ...parts) => join(home, '.loopwright/ledgers', ...parts, `rfc-${RFC}.jsonl`);
const homeOf = () => mkdtempSync(join(tmpdir(), 'lw-home-'));

describe('where the ledger is', () => {
  it('is under the home that the command was given, by owner and repo of the origin in lower case, for the https form', async () => {
    const root = makeRepo();
    git(root, 'remote', 'add', 'origin', 'https://github.com/SamuelDenani/Loopwright.git');
    const home = homeOf();
    expect((await rule(root, home)).code).toBe(0);
    expect(JSON.parse(readFileSync(fileIn(home, 'samueldenani', 'loopwright'), 'utf8')).type).toBe('ruling');
  });

  it('is the same for the ssh forms, with a user or without one', async () => {
    for (const url of ['git@github.com:SamuelDenani/Loopwright.git', 'ssh://git@github.com/SamuelDenani/Loopwright', 'github.com:SamuelDenani/Loopwright.git']) {
      const root = makeRepo();
      git(root, 'remote', 'add', 'origin', url);
      const home = homeOf();
      expect((await rule(root, home)).code, url).toBe(0);
      expect(readFileSync(fileIn(home, 'samueldenani', 'loopwright'), 'utf8'), url).toContain('"type":"ruling"');
    }
  });

  it('is local/<folder of the main worktree> with no remote, so that every worktree of a repo reaches the same file', async () => {
    const root = makeRepo();
    const other = join(mkdtempSync(join(tmpdir(), 'lw-tree-')), 'branch');
    git(root, 'worktree', 'add', '-q', '-b', 'other', other);
    const home = homeOf();
    expect((await rule(root, home)).code).toBe(0);
    expect((await rule(other, home)).code).toBe(0);
    const text = readFileSync(fileIn(home, 'local', basename(realpathSync(root)).toLowerCase()), 'utf8');
    expect(text.trim().split('\n')).toHaveLength(2);
  });

});

describe('a ledger that cannot have a folder of its own', () => {
  it.each([
    ['https://github.com/owner/we ird.git', 'we ird'],
    ['https://github.com/owner/..', '..'],
    ['https://github.com/owner/ré.git', 'ré'],
  ])('refuses a part that is not [a-z0-9._-]+, or is . or .. (%s)', async (url, part) => {
    const root = makeRepo();
    git(root, 'remote', 'add', 'origin', url);
    const home = homeOf();
    const { code, out } = await rule(root, home);
    expect(code).toBe(1);
    expect(out).toContain(`REFUSED ledger: "${part}" cannot be the name of a ledger folder`);
    expect(out.endsWith('. Fix the origin of this repo.')).toBe(true);
  });

  it('refuses the folder of the main worktree when it has a name that no ledger folder may have, and there is no remote', async () => {
    const root = join(mkdtempSync(join(tmpdir(), 'lw-odd-')), 'My Repo');
    mkdirSync(root);
    git(root, 'init', '-q');
    const { code, out } = await rule(root, homeOf());
    expect(code).toBe(1);
    expect(out).toBe('REFUSED ledger: "my repo" cannot be the name of a ledger folder: it has to be [a-z0-9._-]+ and not "." or "..". Add an origin to this repo, or rename its folder.');
  });
});
