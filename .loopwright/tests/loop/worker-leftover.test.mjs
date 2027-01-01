import { describe, it, expect } from 'vitest';
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { saveLeftover } from '../../loop/lib/worker/leftover.mjs';
import { git, writeFiles } from './support.mjs';
import { BINARY, BRANCH, taskRepo, tmp, treeAfterApply, treeOfCopy } from './worker-leftover-support.mjs';

const stage = (root) => git(root, 'add', '-A');
const CHANGES = [
  ['a new file that is staged', (root) => { writeFiles(root, { 'staged.txt': 'new\n' }); stage(root); }],
  ['an edit that is not staged', (root) => writeFiles(root, { 'a.txt': 'one\ntwo\nthree\n' })],
  ['a file that is not tracked, in a new folder', (root) => writeFiles(root, { 'new/dir/loose.txt': 'loose\n' })],
  ['a new binary file', (root) => writeFileSync(join(root, 'new.dat'), Buffer.concat([BINARY, BINARY]))],
  ['a binary file that changed', (root) => writeFileSync(join(root, 'bin.dat'), Buffer.from([9, 0, 0, 3]))],
  ['a file that is deleted', (root) => rmSync(join(root, 'gone.txt'))],
  ['a file that is deleted and staged', (root) => git(root, 'rm', '-q', 'gone.txt')],
  ['a rename that is staged', (root) => git(root, 'mv', 'old-name.txt', 'new-name.txt')],
  ['a rename with an edit', (root) => { git(root, 'mv', 'old-name.txt', 'new-name.txt'); writeFiles(root, { 'new-name.txt': 'rename me, with an edit\n' }); }],
  ['the executable bit', (root) => chmodSync(join(root, 'run.sh'), 0o755)],
  ['names with a space', (root) => writeFiles(root, { 'with space.txt': 'x\n', 'keep sp ace.txt': 'changed\n' })],
  ['an edit that is staged and edited again', (root) => { writeFiles(root, { 'a.txt': 'staged\n' }); stage(root); writeFiles(root, { 'a.txt': 'staged\nmore\n' }); }],
  ['an empty new file', (root) => writeFileSync(join(root, 'empty.txt'), '')],
];

describe('what is not committed, saved as a patch', () => {
  it.each(CHANGES)('keeps %s, puts the worktree back, and the patch makes the same tree', (_, change) => {
    const root = taskRepo();
    const head = git(root, 'rev-parse', 'HEAD').trim();
    change(root);
    const expected = treeOfCopy(root);
    const patch = join(tmp(), 'left.patch');
    expect(saveLeftover({ cwd: root, branch: BRANCH, patch })).toEqual({ patch, head });
    expect(git(root, 'status', '--porcelain')).toBe('');
    expect(git(root, 'rev-parse', 'HEAD').trim()).toBe(head);
    expect(treeAfterApply(root, patch)).toBe(expected);
  });

  it('gives no patch for a clean tree, and writes none', () => {
    const root = taskRepo();
    const patch = join(tmp(), 'left.patch');
    expect(saveLeftover({ cwd: root, branch: BRANCH, patch })).toEqual({ patch: null, head: git(root, 'rev-parse', 'HEAD').trim() });
    expect(existsSync(patch)).toBe(false);
  });

  it('leaves an ignored file where it is, and out of the patch', () => {
    const root = taskRepo();
    writeFiles(root, { 'ignored.log': 'noise\n', 'run-folder/state.json': '{}', 'a.txt': 'edited\n' });
    const patch = join(tmp(), 'left.patch');
    saveLeftover({ cwd: root, branch: BRANCH, patch });
    expect(readFileSync(join(root, 'ignored.log'), 'utf8')).toBe('noise\n');
    expect(existsSync(join(root, 'run-folder/state.json'))).toBe(true);
    expect(readFileSync(patch, 'utf8')).not.toMatch(/ignored\.log|state\.json/);
  });

  it('can keep the patch in an ignored folder of the worktree itself, and it survives the clean', () => {
    const root = taskRepo();
    writeFiles(root, { 'loose.txt': 'loose\n' });
    const patch = join(root, 'run-folder', 'd14', 'left.patch');
    saveLeftover({ cwd: root, branch: BRANCH, patch });
    expect(readFileSync(patch, 'utf8')).toContain('loose.txt');
    expect(git(root, 'status', '--porcelain')).toBe('');
  });
});
