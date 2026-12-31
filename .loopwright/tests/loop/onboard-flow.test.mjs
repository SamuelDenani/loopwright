import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sendAll } from './personas-support.mjs';
import { AREAS, answer, answerAll, inNewProcess, lines, onboard, report, reportOf, shop, stateOf, status } from './onboard-support.mjs';

const ALL_PERSONAS = ['checkout', 'catalog', 'rest'].flatMap((area) => ['builder', 'reviewer'].map((role) => ({ area, role })));

describe('loop onboard', () => {
  it('lists its subcommands, one line each, when it gets none or one it does not have', async () => {
    for (const argv of [[], ['nope']]) {
      const result = await onboard('/nonexistent', argv);
      expect(result.code).toBe(argv.length === 0 ? 0 : 2);
      for (const name of ['answer', 'map', 'start', 'status']) expect(result.out).toMatch(new RegExp(`^ {2}${name} +\\S`, 'm'));
    }
  });

  it('is not started before start, and exits 1 saying what comes first', async () => {
    const root = shop();
    const result = await onboard(root, ['status']);
    expect(result.code).toBe(1);
    expect(lines(result.out).at(-1)).toMatch(/^Next: .*loop onboard start/);
    expect(await status(root)).toMatchObject({ started: false, complete: false, next: { phase: 'survey', action: 'start' } });
  });

  it('records the survey on start, and loses nothing when it runs again', async () => {
    const root = shop();
    expect((await onboard(root, ['start'])).code).toBe(0);
    expect(stateOf(root).phases).toEqual({ survey: '2026-01-02' });
    await answer(root, 'product', 'A shop.');
    const again = await onboard(root, ['start']);
    expect(again.code).toBe(0);
    expect(again.out).toMatch(/already started/);
    expect(stateOf(root).answers).toEqual({ product: 'A shop.' });
  });

  it('could not run when the folder is not a git repo', async () => {
    expect((await onboard('/nonexistent', ['start'])).code).toBe(2);
  });
});

describe('a person who stops half way', () => {
  it('finds the answers kept, and the next question named, in a process that is new', { timeout: 30_000 }, async () => {
    const root = shop();
    await inNewProcess(root, ['start']);
    expect((await inNewProcess(root, ['answer', 'areas', '--input', '-'], AREAS)).code).toBe(0);
    expect((await inNewProcess(root, ['answer', 'product', '--input', '-'], 'An online shop.')).code).toBe(0);
    const next = JSON.parse((await inNewProcess(root, ['status', '--json'])).out);
    expect(next.questions.answered).toEqual(['areas', 'product']);
    expect(next.next).toMatchObject({ phase: 'interview', action: 'answer', key: 'never' });
    expect(stateOf(root).answers.product).toBe('An online shop.');
  });
});

describe('status', () => {
  it('has the shape that the skill reads', async () => {
    const root = shop();
    await onboard(root, ['start']);
    await answer(root, 'areas', AREAS);
    expect(await status(root)).toEqual({
      started: true,
      complete: false,
      phases: { survey: '2026-01-02', interview: null, map: null, personas: null, check: null },
      next: { phase: 'interview', action: 'answer', key: 'product', expects: expect.any(String) },
      questions: { answered: ['areas'], missing: ['product', 'never', 'offLimits', 'replacing', 'commands', 'shortcuts', 'names'] },
      areas: { all: ['checkout', 'catalog', 'rest'], mapped: [], missing: ['checkout', 'catalog', 'rest'], scans: [] },
      refresh: {},
      personas: { missing: ALL_PERSONAS, proposals: [] },
      check: { changed: ['checkout', 'catalog', 'rest'], red: {} },
      contradicts: {},
      notes: [],
    });
  });

  it('exits 0 only when the five phases are done', async () => {
    const root = shop();
    await answerAll(root);
    for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area));
    expect((await onboard(root, ['status'])).code).toBe(1);
    await sendAll(root);
    expect((await onboard(root, ['status'])).code).toBe(1);
    expect((await onboard(root, ['check'])).code).toBe(0);
    const result = await onboard(root, ['status']);
    expect(result.code).toBe(0);
    expect((await status(root)).next).toBeNull();
  });
});

describe('a repo with a gate', () => {
  it('leaves config.json and baseline.json byte for byte as they were, and asks for no command', async () => {
    const gate = { collectors: { tests: { adapter: 'vitest' } } };
    const root = shop({ '.loopwright/config.json': gate, '.loopwright/baseline.json': { metrics: {} } });
    const before = ['config', 'baseline'].map((name) => readFileSync(join(root, `.loopwright/${name}.json`)));
    await answerAll(root);
    expect((await status(root)).questions.missing).toEqual([]);
    const after = ['config', 'baseline'].map((name) => readFileSync(join(root, `.loopwright/${name}.json`)));
    expect(after).toEqual(before);
  });
});
