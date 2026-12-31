/** Ledgers written by hand, as a session that was killed leaves them, and a status run in a process of its own. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { hashOf } from '../../loop/lib/ledger/approval.mjs';
import { makeRepo } from './support.mjs';
import { RFC, ledgerFile, taskOf } from './ledger-support.mjs';

const CALL = resolve(import.meta.dirname, 'fixtures/call.mjs');
export const T = (n) => `2026-01-01T0${n}:00:00.000Z`;
export const persona = (name, role) => ({ area: 'checkout', role, name, hash: 'h' });
export const dispatch = (id, at, extra) => ({ type: 'dispatch', at: T(at), id, task: 61, area: 'checkout', others: [], model: 'sonnet', paths: ['src/checkout/**'], criteria: ['A1'], head: 'abc', prompt: `/p/${id}.md`, ...extra });
export const coder = (id, at, n) => dispatch(id, at, { role: 'coder', step: { n, of: 3, text: 'x' }, persona: persona('Vera', 'builder') });
export const reviewer = (id, at, reviews) => dispatch(id, at, { role: 'reviewer', scope: 'branch', reviews, persona: persona('Otto', 'reviewer') });
export const back = (dispatch_, at, answer) => ({ type: 'return', at: T(at), dispatch: dispatch_, answer, head: 'abc' });
/** The approval by a person of each task of a `tasks` event, as the ledger writes it: tests that build a state by hand need it before a dispatch. */
export const approvals = ({ tasks, at }) => tasks.map((task) => ({ type: 'approval', at, task: task.id, hash: hashOf(task), by: 'person', who: 'octocat', where: 'said so' }));
export const DONE = { outcome: 'done', evidence: [{ command: 'c', showed: 's' }], notChecked: 'n' };

/** What a session that was killed leaves: one file. Task 61 is under review, 62 waits for 61, 63 asked a question, 64 is merged. */
export const LEDGER = [
  { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61), taskOf(62, { blockedBy: [61] }), taskOf(63, { paths: ['src/catalog/**'] }), taskOf(64)] },
  coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }),
  reviewer('d2', 4, ['d1']), back('d2', 5, { ...DONE, verdict: 'changes', findings: ['Total can go negative.'], criteria: [] }),
  coder('d3', 6, 2), back('d3', 7, { ...DONE, commits: ['def'] }),
  reviewer('d4', 8, ['d3']),
  { ...coder('d5', 2, 1), task: 63, area: 'catalog', persona: { ...persona('Lia', 'builder'), area: 'catalog' } },
  { type: 'return', at: T(3), dispatch: 'd5', answer: { outcome: 'needs-clarification', question: 'Is a negative price a refund?' }, head: 'abc' },
  { type: 'ruling', at: T(9), task: 61, question: 'Cents or euros?', decision: 'Cents.', by: 'author', costIfWrong: 'A migration.' },
  { type: 'merged', at: T(9), task: 64, pr: 70, commit: 'abc1234' },
];

export function written(events) {
  const root = makeRepo();
  const file = ledgerFile(root, root);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, events.map((event) => JSON.stringify(event)).join('\n') + '\n');
  return root;
}
/** A process of its own, which knows nothing but the files. */
export const fresh = (root, ...args) => {
  const { status: code, stdout } = spawnSync(process.execPath, [CALL, root, 'status', '--rfc', String(RFC), ...args], { encoding: 'utf8' });
  return { code, out: stdout.trimEnd() };
};

