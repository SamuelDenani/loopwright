/** `loop audit --rfc`: what a ruling settles, the files of a rebase merge, a task that was closed, and a ledger with a torn line. */
import { describe, it, expect, beforeAll } from 'vitest';
import { appendFileSync } from 'node:fs';
import { onboarded } from './brief-support.mjs';
import { ledgerFile } from './ledger-support.mjs';
import { lines } from './audit-support.mjs';
import { DONE, MERGE_61, T, answered, back, coder, events, forRfc, merged, reviewer, taskOf, untidy } from './audit-rfc-support.mjs';
import { git, writeFiles } from './support.mjs';

beforeAll(() => onboarded().then(() => undefined), 60_000);

const ruling = (task, extra = {}) => ({ type: 'ruling', at: T(9), task, question: 'Why?', decision: 'It is fine.', by: 'author', costIfWrong: 'A fix.', ...extra });
const kinds = (result) => lines(result).filter((line) => line.startsWith('RFC')).map((line) => line.split(':')[0]);

describe('a ruling that settles', () => {
  it('drops the criterion and the file that the author names, for that task and nothing else', async () => {
    const { root } = await untidy();
    events(root, [ruling(61, { settles: ['A2', 'src/catalog/y.ts'] })]);
    const result = await forRfc(root);
    expect(kinds(result)).not.toContain('RFC unmet #61');
    expect(kinds(result)).not.toContain('RFC outside #61');
    expect(kinds(result)).toEqual(['RFC open-task #62', 'RFC open-task #63', 'RFC open-dispatch #62', 'RFC unruled #63']);
  });

  it('drops only what it names: a ruling that names the file leaves the criterion', async () => {
    const { root } = await untidy();
    events(root, [ruling(61, { settles: ['src/catalog/y.ts'] })]);
    expect(kinds(await forRfc(root))).toEqual(expect.arrayContaining(['RFC unmet #61']));
    expect(kinds(await forRfc(root))).not.toContain('RFC outside #61');
  });

  it.each([
    ['by the coordinator', ruling(61, { by: 'coordinator', settles: ['A2', 'src/catalog/y.ts'] })],
    ['of another task', ruling(62, { settles: ['A2', 'src/catalog/y.ts'] })],
    ['with no task', ruling(undefined, { settles: ['A2', 'src/catalog/y.ts'] })],
    ['that names nothing', ruling(61)],
  ])('does not drop anything when it is %s', async (_, event) => {
    const { root } = await untidy();
    events(root, [event]);
    expect(kinds(await forRfc(root))).toEqual(expect.arrayContaining(['RFC unmet #61', 'RFC outside #61']));
  });
});

describe('a criterion that a review answered as not met', () => {
  it('is not met, whatever else the review answered', async () => {
    const root = await onboarded();
    const commit = merged(root, { 'src/checkout/ok.ts': 'export const ok = 1;\n' });
    events(root, [
      { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] },
      coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }),
      reviewer('d2', 4, ['d1']), back('d2', 5, answered(['A2'], ['A1'])),
      { type: 'merged', at: T(6), task: 61, pr: 70, commit, files: ['src/checkout/ok.ts'] },
    ]);
    expect(lines(await forRfc(root)).filter((line) => line.startsWith('RFC unmet')).map((line) => line.split('.')[0])).toEqual(['RFC unmet #61: criterion A1 was met by no branch review']);
  });
});

describe('the files of a merge', () => {
  it('include the files that the PR was recorded with, when the commit is only the tip of a rebase', async () => {
    const root = await onboarded();
    const commit = merged(root, { 'src/checkout/ok.ts': 'export const ok = 1;\n' });
    events(root, [{ type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] }, { type: 'merged', at: T(2), task: 61, pr: 70, commit, files: ['src/checkout/ok.ts', 'src/catalog/y.ts'] }]);
    const found = lines(await forRfc(root));
    expect(found.filter((line) => line.startsWith('RFC outside'))).toEqual([expect.stringContaining('changed src/catalog/y.ts, outside its paths')]);
    expect(found.filter((line) => line.startsWith('NOTE merge'))).toEqual([]);
  });

  it('are read from the PR even when the commit is not in this clone, and that is said', async () => {
    const root = await onboarded();
    events(root, [{ type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] }, { type: 'merged', at: T(2), task: 61, pr: 70, commit: 'deadbeef1234567', files: ['src/catalog/y.ts'] }]);
    const found = lines(await forRfc(root));
    expect(found.filter((line) => line.startsWith('RFC'))).toEqual(expect.arrayContaining([expect.stringContaining('RFC outside #61: its merge commit deadbee changed src/catalog/y.ts')]));
    expect(found.some((line) => line.startsWith('RFC unknown'))).toBe(false);
    expect(found.filter((line) => line.startsWith('NOTE merge'))).toEqual(['NOTE merge #61: its merge commit deadbeef1234567 is not in this clone; the audit read the files recorded with the merge.']);
  });

  it('say nothing of one commit when the merge has two parents', async () => {
    const root = await onboarded();
    merged(root, {});
    git(root, 'checkout', '-q', '-b', 'task');
    writeFiles(root, { 'src/checkout/ok.ts': 'export const ok = 1;\n' });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'work');
    git(root, 'checkout', '-q', 'main');
    git(root, 'merge', '--no-ff', '-q', '-m', 'merge task', 'task');
    const commit = git(root, 'rev-parse', 'HEAD').trim();
    events(root, [{ type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] }, { type: 'merged', at: T(2), task: 61, pr: 70, commit }]);
    expect(lines(await forRfc(root)).filter((line) => line.startsWith('NOTE merge'))).toEqual([]);
  });
});

describe('a task that was closed without a merge', () => {
  it('is named as closed, and is not read as merged: no criterion and no file of it is asked about', async () => {
    const root = await onboarded();
    const commit = merged(root, MERGE_61);
    events(root, [
      { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61), taskOf(62)] },
      { type: 'merged', at: T(2), task: 61, pr: 70, commit, files: Object.keys(MERGE_61) },
      { type: 'closed', at: T(3), task: 62, why: 'Dropped for now.' },
      ruling(61, { settles: ['A1', 'A2', 'src/catalog/y.ts'] }),
    ]);
    expect(await forRfc(root)).toEqual({ code: 0, out: 'Nothing is stale in the map or the personas.\nRFC 12 adds up: 1 merged, 1 closed without a merge (#62), nothing is open, every merged task met its criteria, and no merge touched a file outside its task.' });
  });
});

describe('a ledger with a torn line', () => {
  it('says so as a note, and is no problem on its own', async () => {
    const root = await onboarded();
    events(root, [{ type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] }, { type: 'closed', at: T(2), task: 61, why: 'Dropped.' }]);
    appendFileSync(ledgerFile(root), '{"type":"merged", torn\n');
    const result = await forRfc(root);
    expect(result.code).toBe(0);
    expect(lines(result).at(-1)).toBe('NOTE ledger ledger: line 3 of the ledger is torn and was skipped.');
  });
});
