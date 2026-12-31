/** `loop audit --rfc <N>`: the state of the ledger of an RFC, and what its merges did. */
import { describe, it, expect, beforeAll } from 'vitest';
import { onboarded } from './brief-support.mjs';
import { audit, lines } from './audit-support.mjs';
import { DONE, MERGE_61, T, answered, back, coder, events, forRfc, merged, reviewer, taskOf, untidy } from './audit-rfc-support.mjs';
import { git, writeFiles } from './support.mjs';

beforeAll(() => onboarded().then(() => undefined), 60_000);

describe('audit of an RFC that does not add up', () => {
  it('lists every task not finished, each dispatch open, each block with no ruling, each criterion that no review met, and each file outside the paths', async () => {
    const { root, commit } = await untidy();
    const result = await forRfc(root);
    expect(result.code).toBe(1);
    expect(lines(result)).toEqual([
      'RFC open-task #62: "Task 62" is running. Fix: loop status --rfc 12',
      'RFC open-task #63: "Task 63" is blocked. Fix: loop status --rfc 12',
      'RFC open-dispatch #62: d3 (coder Vera · catalog) is still out: step 1 of 3, since 2026-01-01T07:00:00.000Z. Fix: loop ledger return --rfc 12 --dispatch d3',
      'RFC unruled #63: d4 is blocked, it waits for: the schema. Fix: a person settles it with loop ledger ruling --rfc 12',
      expect.stringMatching(/^RFC unmet #61: criterion A2 was met by no branch review\. Fix: a person records it with loop ledger ruling --rfc 12 --input - and the body \{.*"settles":\["A2"\]\}$/),
      expect.stringMatching(new RegExp(`^RFC outside #61: its merge commit ${commit.slice(0, 7)} changed src/catalog/y\\.ts, outside its paths \\(src/checkout/\\*\\*\\)\\. Fix: .*"settles":\\["src/catalog/y\\.ts"\\]\\}$`)),
      `NOTE merge #61: its merge commit ${commit.slice(0, 7)} has one parent and no "files" were recorded, so the audit read that one commit only; a rebase merge has more. Record the files of the PR with ledger merged, from: gh api repos/{owner}/{repo}/pulls/70/files --paginate (\`gh pr view --json files\` stops at 100 files).`,
    ]);
  });

  it('says a commit that this clone does not have, and does not pass it', async () => {
    const root = await onboarded();
    events(root, [{ type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] }, { type: 'merged', at: T(2), task: 61, pr: 70, commit: 'deadbeef1234567' }]);
    const result = await forRfc(root);
    expect(result.code).toBe(1);
    expect(lines(result).filter((line) => line.startsWith('RFC unknown'))).toEqual(['RFC unknown #61: its merge commit deadbeef1234567 is not in this clone, so what it changed is not known. Fix: git fetch, then audit again']);
  });
});

describe('audit of an RFC that adds up', () => {
  it('exits 0, whatever the merge changed inside its paths, its spec and the shared files', async () => {
    const root = await onboarded();
    const inside = Object.fromEntries(Object.entries(MERGE_61).filter(([path]) => path !== 'src/catalog/y.ts'));
    const commit = merged(root, inside);
    events(root, [
      { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] },
      coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }),
      reviewer('d2', 4, ['d1']), back('d2', 5, answered(['A1', 'A2'])),
      { type: 'merged', at: T(6), task: 61, pr: 70, commit, files: Object.keys(inside) },
    ]);
    const result = await forRfc(root);
    expect(result).toEqual({ code: 0, out: 'Nothing is stale in the map or the personas.\nRFC 12 adds up: 1 merged, nothing is open, every merged task met its criteria, and no merge touched a file outside its task.' });
  });
});

describe('audit of a task that was merged with a merge commit', () => {
  it('reads what the branch changed, against the first parent', async () => {
    const root = await onboarded();
    merged(root, {});
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'src/catalog/y.ts': 'export const y = 1;\n' });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'work');
    git(root, 'checkout', '-q', 'main');
    git(root, 'merge', '--no-ff', '-q', '-m', 'merge task', 'task');
    const commit = git(root, 'rev-parse', 'HEAD').trim();
    events(root, [{ type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] }, { type: 'merged', at: T(2), task: 61, pr: 70, commit }]);
    expect(lines(await forRfc(root)).filter((line) => line.startsWith('RFC outside'))).toEqual([expect.stringContaining('changed src/catalog/y.ts, outside its paths')]);
  });
});

describe('an audit of an RFC that cannot run', () => {
  it('exits 2 when the RFC has no ledger, and for an RFC that is not a number', async () => {
    const root = await onboarded();
    const result = await forRfc(root);
    expect([result.code, result.out]).toEqual([2, 'loop audit: there is no ledger for RFC 12 in this repo']);
    expect((await audit(root, '--rfc')).code).toBe(2);
  });
});
