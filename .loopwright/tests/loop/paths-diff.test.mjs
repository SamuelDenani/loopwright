import { describe, it, expect } from 'vitest';
import { git, writeFiles } from './support.mjs';
import { merged, out, paths, repoWith, taskOf, tasksEvent, writeLedgers } from './next-support.mjs';

const TASKS = [
  taskOf(61, { title: 'Running one', paths: ['src/a/**'] }),
  taskOf(62, { title: 'This one', paths: ['src/own/**'] }),
  taskOf(63, { title: 'Merged one', paths: ['src/b/**'] }),
];

const commit = (root, message) => {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
  return git(root, 'rev-parse', 'HEAD').trim();
};

/** main has the merge of #63, which touched a shared file; the branch of #62 was cut before it and has changed five files. */
function fixture(events = (sha) => [tasksEvent(TASKS), out(61, 'd1'), out(62, 'd2', 3), merged(63, 8, sha)]) {
  const root = repoWith({ map: { shared: ['package-lock.json'] }, files: { 'package-lock.json': '{}', 'src/own/base.ts': 'a' } });
  git(root, 'checkout', '-q', '-b', 'task/62');
  git(root, 'checkout', '-q', 'main');
  writeFiles(root, { 'src/b/merged.ts': 'm', 'package-lock.json': '{"a":1}' });
  const sha = commit(root, 'merge #63');
  git(root, 'checkout', '-q', 'task/62');
  writeFiles(root, { 'src/own/ok.ts': 'k', 'src/other/extra.ts': 'e', 'src/a/clash.ts': 'c', 'src/b/late.ts': 'l', 'package-lock.json': '{"b":2}' });
  commit(root, 'work of #62');
  return writeLedgers(root, { 12: events(sha) });
}

describe('loop paths --diff on a repo with real branches (A4)', () => {
  it('lists the files outside the declaration, and says that a collision needs an update onto it', async () => {
    const { code, out: text } = await paths(fixture(), '--task', '62', '--diff');
    expect(code).toBe(1);
    expect(text.split('\n')).toEqual([
      '#62 This one: no plan has come back, so these are the paths it was registered with',
      '  src/own/**',
      'Changed against main: 5 files',
      'Outside what #62 declared:',
      '  src/a/clash.ts',
      '  src/b/late.ts',
      '  src/other/extra.ts',
      'Regenerate after updating, never merge by hand:',
      '  package-lock.json (changed by #63 too)',
      'REFUSED paths: #62 collides with #61, which runs, in src/a/clash.ts: it waits for #61 to merge, then updates onto it and is reviewed again as merged',
      'REFUSED paths: #62 collides with #63, merged and not in this branch yet, in src/b/late.ts: update onto it and review again as merged',
    ]);
  });

  it('stops counting a merged task once its merge is in the branch, and with it the file to regenerate', async () => {
    const root = fixture();
    git(root, 'merge', '-q', '-X', 'ours', 'main', '-m', 'update onto main');
    const { code, out: text } = await paths(root, '--task', '62', '--diff');
    expect(text).not.toContain('#63');
    expect(text).not.toContain('Regenerate');
    expect(text).toContain('REFUSED paths: #62 collides with #61, which runs');
    expect(code).toBe(1);
  });

});

describe('loop paths --diff, after the update and at the edges', () => {
  it('exits 0 when only files outside the declaration are left, and still lists them', async () => {
    const root = fixture((sha) => [tasksEvent(TASKS), out(62, 'd2', 3), merged(63, 8, sha)]);
    git(root, 'merge', '-q', '-X', 'ours', 'main', '-m', 'update onto main');
    const { code, out: text } = await paths(root, '--task', '62', '--diff');
    expect(text).toContain('Outside what #62 declared:\n  src/a/clash.ts');
    expect(text).toContain('Nothing collides with what runs.');
    expect(code).toBe(0);
  });

  it('counts a merge that this repo does not have as one that is not in the branch', async () => {
    const root = fixture((sha) => [tasksEvent(TASKS), out(62, 'd2', 3), merged(63, 8, 'abcdef1')]);
    const { code, out: text } = await paths(root, '--task', '62', '--diff');
    expect(code).toBe(1);
    expect(text).toContain('collides with #63, merged and not in this branch yet, in src/b/late.ts');
    expect(text).not.toContain('Regenerate');
  });

  it('says it as data with --json', async () => {
    const result = await paths(fixture(), '--task', '62', '--diff', '--json');
    const { diff, ok } = JSON.parse(result.out);
    expect(ok).toBe(false);
    expect(diff.outside).toEqual(['src/a/clash.ts', 'src/b/late.ts', 'src/other/extra.ts']);
    expect(diff.collisions.map(({ with: { id }, status, files }) => [id, status, files])).toEqual([[61, 'running', ['src/a/clash.ts']], [63, 'merged', ['src/b/late.ts']]]);
    expect(diff.regenerate).toEqual([{ file: 'package-lock.json', by: [{ rfc: 12, id: 63 }] }]);
  });

  it('could not run when the base of the RFC is not a branch of this repo', async () => {
    const root = fixture();
    git(root, 'branch', '-m', 'main', 'trunk');
    const { code, out: text } = await paths(root, '--task', '62', '--diff');
    expect(code).toBe(2);
    expect(text).toContain('the base "main" is not a branch of this repo');
  });
});
