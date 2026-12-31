import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { callLoop, makeRepo } from './support.mjs';
import { RFC, ledgerFile, taskOf } from './ledger-support.mjs';

const CALL = resolve(import.meta.dirname, 'fixtures/call.mjs');
const T = (n) => `2026-01-02T0${n}:00:00.000Z`;
const persona = (name, role) => ({ area: 'checkout', role, name, hash: 'h' });
const dispatch = (id, at, extra) => ({ type: 'dispatch', at: T(at), id, task: 61, area: 'checkout', others: [], model: 'sonnet', paths: ['src/checkout/**'], criteria: ['A1'], head: 'abc', prompt: `/p/${id}.md`, ...extra });
const coder = (id, at, n) => dispatch(id, at, { role: 'coder', step: { n, of: 3, text: 'x' }, persona: persona('Vera', 'builder') });
const reviewer = (id, at, reviews) => dispatch(id, at, { role: 'reviewer', scope: 'branch', reviews, persona: persona('Otto', 'reviewer') });
const back = (dispatch_, at, answer) => ({ type: 'return', at: T(at), dispatch: dispatch_, answer, head: 'abc' });
const DONE = { outcome: 'done', evidence: [{ command: 'c', showed: 's' }], notChecked: 'n' };

/** What a session that was killed leaves: one file. Task 61 is under review, 62 waits for 61, 63 asked a question, 64 is merged. */
const LEDGER = [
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

function written(events) {
  const root = makeRepo();
  const file = ledgerFile(root, root);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, events.map((event) => JSON.stringify(event)).join('\n') + '\n');
  return root;
}
/** A process of its own, which knows nothing but the files. */
const fresh = (root, ...args) => {
  const { status: code, stdout } = spawnSync(process.execPath, [CALL, root, 'status', '--rfc', String(RFC), ...args], { encoding: 'utf8' });
  return { code, out: stdout.trimEnd() };
};

describe('loop status after the session that wrote the ledger is gone (A6)', () => {
  it('says who is on what, in which area, since when, and how many rounds', () => {
    const { tasks } = JSON.parse(fresh(written(LEDGER), '--json').out);
    const byId = Object.fromEntries(tasks.map((task) => [task.id, task]));
    expect(tasks.map(({ id, status: s }) => [id, s])).toEqual([[61, 'running'], [62, 'waiting'], [63, 'needs-answer'], [64, 'merged']]);
    expect(byId[61].open).toEqual([{ dispatch: 'd4', role: 'reviewer', name: 'Otto', area: 'checkout', since: T(8), label: 'reviewer Otto · checkout' }]);
    expect(byId[61].rounds).toHaveLength(4);
    expect(byId[62].waitsOn).toEqual([61]);
    expect(byId[64].merged).toEqual({ pr: 70, commit: 'abc1234', at: T(9) });
  });

  it('says what waits on the person, and keeps the rulings', () => {
    const json = JSON.parse(fresh(written(LEDGER), '--json').out);
    expect(json.waitingOnPerson).toEqual([{ task: 63, dispatch: 'd5', outcome: 'needs-clarification', text: 'Is a negative price a refund?' }]);
    expect(json.rulings).toEqual([LEDGER.at(-2)]);
    expect(json.torn).toEqual([]);
  });

  it('prints the same in words', () => {
    const { code, out } = fresh(written(LEDGER));
    expect(code).toBe(0);
    expect(out.split('\n')).toEqual([
      'RFC 12 · 4 tasks · base main',
      '#61 Task 61: running',
      `  reviewer Otto · checkout since ${T(8)} (d4)`,
      '  4 rounds',
      '#62 Task 62: waiting on #61',
      '#63 Task 63: needs-answer',
      '  1 round',
      '#64 Task 64: merged (PR 70)',
      '',
      'Waits on the person:',
      '  #63 d5 needs-clarification: Is a negative price a refund?',
      '',
      'Rulings:',
      '  #61 Cents or euros? Cents. (author; if wrong: A migration.)',
    ]);
  });
});

describe('loop status with no --rfc, or with no ledger', () => {
  it('lists the ledgers of this repo, one line each', async () => {
    const root = written(LEDGER);
    expect((await callLoop(['status'], { root, home: root })).out).toBe('RFC 12: 4 tasks (1 running, 1 waiting, 1 needs-answer, 1 merged)');
    expect(JSON.parse((await callLoop(['status', '--json'], { root, home: root })).out)).toEqual({
      ledgers: [{ rfc: 12, tasks: { running: 1, waiting: 1, 'needs-answer': 1, merged: 1 }, torn: 0 }],
    });
  });

  it('says so and exits 0 when there is none', async () => {
    const root = makeRepo();
    expect(await callLoop(['status', '--rfc', '12'], { root })).toEqual({ code: 0, out: 'There is no ledger for RFC 12 in this repo.' });
    expect(await callLoop(['status'], { root })).toEqual({ code: 0, out: 'There is no ledger in this repo.' });
    expect(JSON.parse((await callLoop(['status', '--rfc', '12', '--json'], { root })).out)).toEqual({ rfc: 12, ledger: null });
  });

  it('has a ledger that holds nothing but a ruling', async () => {
    const root = written([{ type: 'ruling', at: T(1), question: 'Q?', decision: 'D.', by: 'author', costIfWrong: 'C.' }]);
    const { out } = await callLoop(['status', '--rfc', '12'], { root, home: root });
    expect(out.split('\n')).toEqual(['RFC 12 · 0 tasks', '', 'Rulings:', '  Q? D. (author; if wrong: C.)']);
  });

  it('is usage for an --rfc that is not a number', async () => {
    expect((await callLoop(['status', '--rfc', 'x'], { root: makeRepo() })).code).toBe(2);
  });
});
