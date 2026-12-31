/** What the tests of `loop audit --rfc` share: ledgers written by hand, a merge commit that a task could have left, and an untidy RFC. */
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { onboarded } from './brief-support.mjs';
import { RFC, ledgerFile, taskOf } from './ledger-support.mjs';
import { DONE, T, back, coder, reviewer } from './ledger-written.mjs';
import { audit } from './audit-support.mjs';
import { git, writeFiles } from './support.mjs';

export const events = (root, list) => {
  mkdirSync(dirname(ledgerFile(root)), { recursive: true });
  appendFileSync(ledgerFile(root), list.map((event) => JSON.stringify(event)).join('\n') + '\n');
};
export const forRfc = (root) => audit(root, '--rfc', String(RFC));
/** The answer of a branch review: `met` criteria are met, `unmet` are not. */
export const answered = (met, unmet = []) => ({ ...DONE, verdict: unmet.length > 0 ? 'changes' : 'approved', findings: unmet.length > 0 ? ['Not met.'] : [], criteria: [...met.map((id) => ({ id, met: true, ran: 'r', showed: 's' })), ...unmet.map((id) => ({ id, met: false, ran: 'r', showed: 's' }))] });

/** A commit that a merge of task 61 could have left: one file inside its paths, one outside, its spec, and a shared file. */
export function merged(root, files) {
  // What onboarding left is not part of the task.
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'onboarding');
  writeFiles(root, files);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'task 61');
  return git(root, 'rev-parse', 'HEAD').trim();
}

export const MERGE_61 = { 'src/checkout/ok.ts': 'export const ok = 1;\n', 'src/catalog/y.ts': 'export const y = 1;\n', 'docs/specs/issue-61.md': '# spec\n', 'package-lock.json': '{"a":1}\n' };

/** Task 61 merged with A2 unanswered and a file outside its paths; 62 has a dispatch out; 63 is blocked and nobody ruled. */
export async function untidy() {
  const root = await onboarded();
  const commit = merged(root, MERGE_61);
  events(root, [
    { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61), taskOf(62, { paths: ['src/catalog/**'] }), taskOf(63, { paths: ['src/catalog/**'] })] },
    coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }),
    reviewer('d2', 4, ['d1']), back('d2', 5, answered(['A1'])),
    { type: 'merged', at: T(6), task: 61, pr: 70, commit },
    { ...coder('d3', 7, 1), task: 62, area: 'catalog' },
    { ...coder('d4', 7, 1), task: 63, area: 'catalog' }, back('d4', 8, { outcome: 'blocked', waitsFor: 'the schema' }),
  ]);
  return { root, commit };
}

export { DONE, T, back, coder, reviewer, taskOf };
