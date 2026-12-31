import { describe, it, expect } from 'vitest';
import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ledgerFile } from './ledger-support.mjs';
import { callLoop } from './support.mjs';
import { GIFT, T, closed, force, merged, next, nextJson, out, planned, shop, taskOf, tasksEvent } from './next-support.mjs';

const ids = (list) => list.map(({ id }) => id);
const waits = (json, id) => json.wait.find((one) => one.id === id).reasons;

describe('loop next, the gift card RFC', () => {
  it('starts the three that are disjoint, and says what the fourth waits for (A1)', async () => {
    const json = await nextJson(shop({ 12: [tasksEvent(GIFT)] }));
    expect(ids(json.start)).toEqual([61, 62, 63]);
    expect(waits(json, 64)).toEqual([{ kind: 'blocked', by: [62] }, { kind: 'limit', limit: 3, held: [61, 62, 63].map((id) => ({ rfc: 12, id })) }]);
  });

  it('says it in words', async () => {
    const { code, out: text } = await next(shop({ 12: [tasksEvent(GIFT)] }));
    expect(code).toBe(0);
    expect(text.split('\n')).toEqual([
      'RFC 12 · limit 3 · 0 running',
      '',
      'Start now:',
      '  #61 Catalog page: src/catalog/**',
      '  #62 Card balance: src/payments/**',
      '  #63 Code by e-mail: src/mail/**',
      '',
      'Waits:',
      '  #64 Pay with a card: src/checkout/**',
      '    waits for #62',
      '    the limit is 3 and #61, #62, #63 fill it',
    ]);
  });

  it('starts the fourth once the balance is merged, and the others are still running', async () => {
    const events = [tasksEvent(GIFT), out(61, 'd1'), out(62, 'd2'), out(63, 'd3'), merged(62, 8)];
    const json = await nextJson(shop({ 12: events }));
    expect(json.running.map(({ id }) => id)).toEqual([61, 63]);
    expect(ids(json.start)).toEqual([64]);
    expect(json.wait).toEqual([]);
  });
});

describe('what runs', () => {
  it('counts every task that had a dispatch and has not ended, a blocked one too', async () => {
    const blocked = { type: 'return', at: T(3), dispatch: 'd1', answer: { outcome: 'blocked', waitsFor: 'The API key.' }, head: 'abc' };
    const events = [tasksEvent([taskOf(61), taskOf(62, { paths: ['src/checkout/place.ts'] }), taskOf(63, { paths: ['src/mail/**'] })]), out(61, 'd1'), blocked, out(63, 'd2'), closed(63, 9)];
    const json = await nextJson(shop({ 12: events }));
    expect(json.running.map(({ id }) => id)).toEqual([61]);
    expect(waits(json, 62)).toEqual([{ kind: 'overlap', with: { rfc: 12, id: 61 }, ours: 'src/checkout/place.ts', theirs: 'src/checkout/**' }]);
  });

  it('counts the tasks of the other RFCs of this repo, for overlap and for the limit', async () => {
    const other = [tasksEvent([taskOf(40, { paths: ['src/catalog/**'] })]), out(40, 'd1')];
    const json = await nextJson(shop({ 12: [tasksEvent(GIFT)], 7: other }, { config: { loop: { maxParallel: 2 } } }));
    expect(json.running).toEqual([{ rfc: 7, id: 40, title: 'Task 40', paths: ['src/catalog/**'] }]);
    expect(waits(json, 61)).toEqual([{ kind: 'overlap', with: { rfc: 7, id: 40 }, ours: 'src/catalog/**', theirs: 'src/catalog/**' }]);
    expect(ids(json.start)).toEqual([62]);
    expect(waits(json, 63)).toEqual([{ kind: 'limit', limit: 2, held: [{ rfc: 7, id: 40 }, { rfc: 12, id: 62 }] }]);
  });

  it('takes the paths of the last plan that came back, and before a plan those it was registered with', async () => {
    const events = [tasksEvent([taskOf(61, { paths: ['src/catalog/**'] }), taskOf(62, { paths: ['src/payments/**'] })]), ...planned(61, 'd1', ['src/payments/ledger/**']), out(61, 'd3', 5)];
    const json = await nextJson(shop({ 12: events }));
    expect(json.running[0].paths).toEqual(['src/payments/ledger/**']);
    expect(waits(json, 62)[0]).toMatchObject({ ours: 'src/payments/**', theirs: 'src/payments/ledger/**' });
  });

  it('takes the last of two plans that came back, not the first', async () => {
    const events = [tasksEvent([taskOf(61)]), ...planned(61, 'd1', ['src/old/**']), ...planned(61, 'd2', ['src/new/**'], 5)];
    expect((await nextJson(shop({ 12: events }))).running[0].paths).toEqual(['src/new/**']);
  });

  it('does not take the paths of a plan that has not come back', async () => {
    const [plan] = planned(61, 'd1', ['src/payments/**']);
    const json = await nextJson(shop({ 12: [tasksEvent([taskOf(61)]), plan] }));
    expect(json.running[0].paths).toEqual(['src/checkout/**']);
  });
});

describe('the order and the end', () => {
  it('goes over the free tasks in the order they were registered, not by number', async () => {
    const same = ['src/a/**'];
    const json = await nextJson(shop({ 12: [tasksEvent([taskOf(63, { paths: same }), taskOf(61, { paths: same }), taskOf(62, { paths: same })])] }));
    expect(ids(json.start)).toEqual([63]);
    expect(ids(json.wait)).toEqual([61, 62]);
  });

  it('lists a task once when it was registered twice', async () => {
    const json = await nextJson(shop({ 12: [tasksEvent([taskOf(63, { paths: ['src/a/**'] }), taskOf(61, { paths: ['src/b/**'] })]), tasksEvent([taskOf(61, { paths: ['src/b/**'] })], 2)] }));
    expect(ids(json.start)).toEqual([63, 61]);
    expect(json.wait).toEqual([]);
  });

  it('says so when everything is merged or closed', async () => {
    const root = shop({ 12: [tasksEvent([taskOf(61), taskOf(62)]), merged(61, 5), closed(62, 6)] });
    expect(await next(root)).toEqual({ code: 0, out: 'RFC 12 is finished: every task is merged or closed.' });
    expect((await nextJson(root)).finished).toBe(true);
  });

  it('names a torn line of any ledger of the repo, since it could have held a task that runs', async () => {
    const root = shop({ 12: [tasksEvent(GIFT)], 7: [tasksEvent([taskOf(40)])] });
    appendFileSync(join(dirname(ledgerFile(root, root)), 'rfc-7.jsonl'), '{"type":"dispatch","at":"x');
    expect((await next(root)).out.split('\n').at(-1)).toBe('NOTE ledger: line 2 of RFC 7 is torn and was skipped');
  });

  it('says that nothing may start, and exits 0', async () => {
    const root = shop({ 12: [tasksEvent([taskOf(61, { labels: ['ops'] })])] });
    const { code, out: text } = await next(root);
    expect(code).toBe(0);
    expect(text).toContain('Nothing may start now.');
    expect(text).toContain('ops: it never starts');
  });
});

describe('a path written without /**, and a shared file written another way', () => {
  it('holds back a task that meets a folder written bare', async () => {
    const json = await nextJson(shop({ 12: [tasksEvent([taskOf(61, { paths: ['src/catalog'] }), taskOf(62, { paths: ['src/catalog/**'] })])] }));
    expect(ids(json.start)).toEqual([61]);
    expect(waits(json, 62)[0]).toMatchObject({ ours: 'src/catalog/**', theirs: 'src/catalog' });
  });

  it('leaves out a shared file whatever the way the map writes it', async () => {
    const tasks = [taskOf(61, { paths: ['src/a/**', 'package-lock.json'] }), taskOf(62, { paths: ['src/b/**', 'package-lock.json'] })];
    const json = await nextJson(shop({ 12: [tasksEvent(tasks)] }, { map: { shared: ['./package-lock.json'] } }));
    expect(ids(json.start)).toEqual([61, 62]);
  });
});

describe('a force', () => {
  const events = (...more) => [tasksEvent([taskOf(61), taskOf(62, { paths: ['src/checkout/place.ts'] })]), out(61, 'd1'), ...more];

  it('is refused with no word from the person, and then allowed with one, for that task (A5)', async () => {
    expect(ids((await nextJson(shop({ 12: events() }))).start)).toEqual([]);
    const json = await nextJson(shop({ 12: events(force(62, 61, 'Go, I merge them in order.')) }));
    expect(json.start).toEqual([expect.objectContaining({ id: 62, forced: [{ over: 61, said: 'Go, I merge them in order.' }] })]);
  });

  it('is recorded over a task of another RFC with the real command, and then lets the task start', async () => {
    const other = [tasksEvent([taskOf(40, { paths: ['src/checkout/**'] })]), out(40, 'd1')];
    const root = shop({ 12: [tasksEvent([taskOf(62, { paths: ['src/checkout/place.ts'] })])], 7: other });
    expect(ids((await nextJson(root)).start)).toEqual([]);
    const said = JSON.stringify({ task: 62, over: 40, said: 'Go on.' });
    expect((await callLoop(['ledger', 'force', '--rfc', '12', '--input', '-'], { root, home: root, stdin: said })).code).toBe(0);
    expect((await nextJson(root)).start).toEqual([expect.objectContaining({ id: 62, forced: [{ over: 40, said: 'Go on.' }] })]);
  });

  it('is printed with the words', async () => {
    const { out: text } = await next(shop({ 12: events(force(62, 61, 'Go, I merge them in order.')) }));
    expect(text).toContain('  #62 Task 62: src/checkout/place.ts, forced over #61: "Go, I merge them in order."');
  });
});
