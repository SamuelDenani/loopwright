import { describe, it, expect } from 'vitest';
import { appendFileSync } from 'node:fs';
import { callLoop, makeRepo } from './support.mjs';
import { ledgerFile } from './ledger-support.mjs';
import { LEDGER, T, fresh, written } from './ledger-written.mjs';

describe('loop status after the session that wrote the ledger is gone (A6)', () => {
  it('says who is on what, in which area, since when, and how many rounds', () => {
    const { tasks } = JSON.parse(fresh(written(LEDGER), '--json').out);
    const byId = Object.fromEntries(tasks.map((task) => [task.id, task]));
    expect(tasks.map(({ id, status: s }) => [id, s])).toEqual([[61, 'running'], [62, 'waiting'], [63, 'needs-answer'], [64, 'merged']]);
    expect(byId[61].open).toEqual([{ dispatch: 'd4', role: 'reviewer', name: 'Otto', area: 'checkout', since: T(8), label: 'reviewer Otto · checkout', work: 'branch review', model: 'sonnet', prompt: '/p/d4.md' }]);
    expect(byId[61].review).toEqual({ approved: [], toReview: ['checkout'], changes: [] });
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

  it('prints the same in words, with what a person who lost the session needs', () => {
    const { code, out } = fresh(written(LEDGER));
    expect(code).toBe(0);
    expect(out.split('\n')).toEqual([
      'RFC 12 · 4 tasks · base main',
      '#61 Task 61: running',
      '  waits for an approval: none is recorded',
      `  d4 reviewer Otto · checkout: branch review, sonnet, since ${T(8)} (19 h ago)`,
      '    prompt: /p/d4.md',
      '  still to review: checkout',
      '  4 dispatches, 0 fix rounds',
      '#62 Task 62: waiting on #61',
      '  waits for an approval: none is recorded',
      '#63 Task 63: needs-answer',
      '  waits for an approval: none is recorded',
      '  1 dispatch, 0 fix rounds',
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
      ledgers: [{ rfc: 12, tasks: { running: 1, waiting: 1, 'needs-answer': 1, merged: 1 }, torn: [] }],
    });
  });

  it('names the torn lines of each ledger', async () => {
    const root = written(LEDGER);
    appendFileSync(ledgerFile(root, root), '{"type":"ruling","at":"x');
    expect((await callLoop(['status'], { root, home: root })).out).toBe('RFC 12: 4 tasks (1 running, 1 waiting, 1 needs-answer, 1 merged); torn lines: 13');
    const json = JSON.parse((await callLoop(['status', '--json'], { root, home: root })).out);
    expect(json.ledgers[0].torn).toEqual([{ line: 13, text: '{"type":"ruling","at":"x' }]);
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
