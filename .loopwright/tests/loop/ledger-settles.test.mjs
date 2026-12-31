/** A ruling that settles criteria and files of its task, and a merge that records the files of its PR. */
import { describe, it, expect, beforeAll } from 'vitest';
import { pendingOf } from '../../loop/lib/ledger/pending.mjs';
import { A1, SLOW, ledger, registered, status, taskOf, warm } from './ledger-support.mjs';
import { git, makeRepo, writeFiles } from './support.mjs';

beforeAll(warm, SLOW);

const rule = (extra) => ({ task: 61, question: 'Why?', decision: 'It is fine.', by: 'author', costIfWrong: 'A fix.', ...extra });
const REFUSED = (what) => `REFUSED ruling: ${what}`;

describe('a ruling with settles', () => {
  it('takes a criterion of its task', async () => {
    const root = await registered([taskOf(61)]);
    expect((await ledger(root, 'ruling', rule({ settles: [A1.id] }))).code).toBe(0);
  });

  it('refuses what is not of the task, and says which, and why', async () => {
    const root = await registered([taskOf(61)]);
    const result = await ledger(root, 'ruling', rule({ settles: ['A9', 'src/x.ts'] }));
    expect(result.code).toBe(1);
    expect(result.out).toBe([REFUSED('settles "A9" is not a criterion of task #61, and task #61 is not merged'), REFUSED('settles "src/x.ts" is not a criterion of task #61, and task #61 is not merged')].join('\n'));
  });

  it('refuses settles in a ruling by the coordinator, and says that only the author settles', async () => {
    const root = await registered([taskOf(61)]);
    const result = await ledger(root, 'ruling', rule({ by: 'coordinator', settles: [A1.id] }));
    expect([result.code, result.out]).toEqual([1, REFUSED('settles is for the author: only a ruling by the author settles an item')]);
    expect((await ledger(root, 'ruling', rule({ by: 'coordinator' }))).code).toBe(0);
  });

  it('refuses settles with no task, and settles that are not text', async () => {
    const root = await registered([taskOf(61)]);
    expect((await ledger(root, 'ruling', rule({ task: undefined, settles: ['A1'] }))).out).toBe(REFUSED('settles needs "task": it settles what belongs to one task'));
    expect((await ledger(root, 'ruling', rule({ settles: [3] }))).out).toContain('input.settles[0] must be text');
  });

  it('takes a file that the merge of its task changed, and refuses one that it did not', async () => {
    const root = await registered([taskOf(61)]);
    writeFiles(root, { 'src/catalog/y.ts': 'export const y = 1;\n' });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'task');
    const commit = git(root, 'rev-parse', 'HEAD').trim();
    expect((await ledger(root, 'merged', { task: 61, pr: 70, commit })).code).toBe(0);
    expect((await ledger(root, 'ruling', rule({ settles: ['src/catalog/y.ts'] }))).code).toBe(0);
    expect((await ledger(root, 'ruling', rule({ settles: ['src/other.ts'] }))).out).toBe(REFUSED('settles "src/other.ts" is not a criterion of task #61, and the merge of #61 did not change it'));
  });

  it('says that the commit is not in this clone, when that is why', async () => {
    const root = await registered([taskOf(61)]);
    await ledger(root, 'merged', { task: 61, pr: 70, commit: 'deadbeef1234567' });
    expect((await ledger(root, 'ruling', rule({ settles: ['src/x.ts'] }))).out).toContain('its merge commit is not in this clone, and no files were recorded');
    await ledger(root, 'ruling', rule({ settles: ['A1'] }));
  });
});

describe('a merge with files', () => {
  it('keeps the files of the PR, and takes them as the files of the merge for a ruling', async () => {
    const root = await registered([taskOf(61)]);
    expect((await ledger(root, 'merged', { task: 61, pr: 70, commit: 'deadbeef1234567', files: ['a/b.ts', 'c.ts'] })).code).toBe(0);
    expect((await status(root)).tasks[0].merged.files).toEqual(['a/b.ts', 'c.ts']);
    expect((await ledger(root, 'ruling', rule({ settles: ['a/b.ts'] }))).code).toBe(0);
  });

  it('refuses every file that is not a path from the root of the repo, all at once', async () => {
    const root = await registered([taskOf(61)]);
    const files = ['/abs/a.ts', '../up.ts', 'a\\b.ts', '', 'a/../b.ts', 'src/**', 'ok.ts'];
    const result = await ledger(root, 'merged', { task: 61, pr: 70, commit: 'deadbeef1234567', files });
    expect(result.code).toBe(1);
    expect(result.out.split('\n')).toEqual([
      expect.stringContaining('input.files[0]: /abs/a.ts: an absolute path'),
      expect.stringContaining('input.files[1]: ../up.ts: the path leaves the repo'),
      expect.stringContaining('input.files[2]: a\\b.ts: write the path with /'),
      expect.stringContaining('input.files[3]'),
      expect.stringContaining('input.files[4]: a/../b.ts: write the path without ..'),
      expect.stringContaining('input.files[5]: src/**: a file, not a folder or a pattern'),
    ]);
    expect((await ledger(root, 'merged', { task: 61, pr: 70, commit: 'deadbeef1234567', files: ['Src/A.ts'] })).code).toBe(0);
  });

  it('refuses files that are not a list of text', async () => {
    const root = await registered([taskOf(61)]);
    expect((await ledger(root, 'merged', { task: 61, pr: 70, commit: 'deadbeef1234567', files: 'a.ts' })).out).toContain('input.files must be a list');
  });

  it('puts a shared file of the PR in what the merge changed, though its commit was only the tip', () => {
    const root = makeRepo({ 'package-lock.json': '{}\n', 'a.txt': 'a' });
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'a.txt': 'b' });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'tip');
    const commit = git(root, 'rev-parse', 'HEAD').trim();
    git(root, 'checkout', '-q', 'main');
    const merge = { rfc: 12, id: 61, paths: [], commit };
    expect(pendingOf(root, [merge], ['package-lock.json'])[0].sharedChanged).toEqual([]);
    expect(pendingOf(root, [{ ...merge, files: ['package-lock.json', 'a.txt'] }], ['package-lock.json'])[0].sharedChanged).toEqual(['package-lock.json']);
  });
});
