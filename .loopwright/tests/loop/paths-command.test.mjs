import { describe, it, expect } from 'vitest';
import { appendFileSync } from 'node:fs';
import { ledgerFile } from './ledger-support.mjs';
import { callLoop } from './support.mjs';
import { force, out, paths, planned, shop, taskOf, tasksEvent } from './next-support.mjs';

const PAY = taskOf(61, { title: 'Card balance', paths: ['src/payments/**'] });
const SHOP = taskOf(62, { title: 'Pay with a card', paths: ['src/checkout/**'] });
const base = (...more) => [tasksEvent([PAY, SHOP]), out(61, 'd1'), ...more];

describe('loop paths, after a plan (A3)', () => {
  it('tells the task to wait, and names the task and the paths, when the plan grew into a running one', async () => {
    const root = shop({ 12: base(...planned(62, 'd2', ['src/checkout/**', 'src/payments/card.ts'])) });
    const { code, out: text } = await paths(root, '--task', '62');
    expect(code).toBe(1);
    expect(text.split('\n')).toEqual([
      '#62 Pay with a card: the plan d2 says',
      '  src/checkout/**',
      '  src/payments/card.ts',
      'The plan added: src/payments/card.ts',
      'REFUSED paths: #62 waits for #61, which runs: its src/payments/card.ts meets src/payments/** of #61',
    ]);
  });

  it('is fine when the plan keeps inside what it was registered with, and lists nothing as added', async () => {
    const root = shop({ 12: base(...planned(62, 'd2', ['src/checkout/place.ts'])) });
    expect(await paths(root, '--task', '62')).toEqual({ code: 0, out: ['#62 Pay with a card: the plan d2 says', '  src/checkout/place.ts', 'Nothing collides with what runs.'].join('\n') });
  });

  it('checks the registered paths before any plan has come back, and says so', async () => {
    const root = shop({ 12: base() });
    expect(await paths(root, '--task', '62')).toEqual({ code: 0, out: ['#62 Pay with a card: no plan has come back, so these are the paths it was registered with', '  src/checkout/**', 'Nothing collides with what runs.'].join('\n') });
  });

});

describe('loop paths, other tasks and forces', () => {
  it('counts a task of another RFC, and never the task against itself', async () => {
    const other = [tasksEvent([taskOf(40, { paths: ['src/checkout/**'] })]), out(40, 'd1')];
    const root = shop({ 12: base(out(62, 'd3', 4)), 7: other });
    const { code, out: text } = await paths(root, '--task', '62');
    expect(code).toBe(1);
    expect(text).toContain('REFUSED paths: #62 waits for RFC 7 #40, which runs: its src/checkout/** meets src/checkout/** of RFC 7 #40');
    expect(text).not.toContain('of #62');
  });

  it('lets a task through that was forced over the one it meets, and says so', async () => {
    const root = shop({ 12: base(...planned(62, 'd2', ['src/payments/card.ts']), force(62, 61, 'Go on.')) });
    const { code, out: text } = await paths(root, '--task', '62');
    expect(code).toBe(0);
    expect(text).toContain('Forced over #61: "Go on."');
  });

  it('names a torn line, since it could have held a task that runs', async () => {
    const root = shop({ 12: base() });
    appendFileSync(ledgerFile(root, root), '{"type":"dispatch","at":"x');
    expect((await paths(root, '--task', '62')).out.split('\n').at(-1)).toBe('NOTE ledger: line 3 of RFC 12 is torn and was skipped');
  });

  it('says it as data with --json', async () => {
    const root = shop({ 12: base(...planned(62, 'd2', ['src/payments/card.ts'])) });
    const result = await paths(root, '--task', '62', '--json');
    expect(result.code).toBe(1);
    expect(JSON.parse(result.out)).toMatchObject({ task: 62, source: 'plan', paths: ['src/payments/card.ts'], added: ['src/payments/card.ts'], clashes: [{ with: { rfc: 12, id: 61 }, ours: 'src/payments/card.ts', theirs: 'src/payments/**' }] });
  });
});

describe('loop paths, what it refuses to run', () => {
  it('is usage when --rfc or --task is missing or not a number, or an argument is not known', async () => {
    const root = shop({ 12: base() });
    for (const argv of [['paths', '--rfc', '12'], ['paths', '--task', '62'], ['paths', '--rfc', '12', '--task', 'x'], ['paths', '--rfc', '12', '--task', '62', '--nope']]) {
      expect(await callLoop(argv, { root, home: root }), argv.join(' ')).toEqual({ code: 2, out: 'loop paths --rfc <N> --task <id> [--diff] [--json]' });
    }
  });

  it('refuses a task that is not registered, and says when there is no ledger', async () => {
    const root = shop({ 12: base() });
    expect(await paths(root, '--task', '99')).toEqual({ code: 1, out: 'REFUSED paths: task #99 is not registered in RFC 12' });
    expect(await callLoop(['paths', '--rfc', '5', '--task', '1'], { root, home: root })).toEqual({ code: 1, out: 'REFUSED paths: RFC 5 has no ledger in this repo' });
  });
});
