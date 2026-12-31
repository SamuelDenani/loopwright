import { describe, it, expect } from 'vitest';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sendAll } from './personas-support.mjs';
import { AREAS, answer, answerAll, lines, mapOf, onboard, report, reportOf, shop, stateOf, status } from './onboard-support.mjs';

const MAP = (root) => join(root, '.loopwright/map.yml');
const edit = (root, from, to) => {
  const text = readFileSync(MAP(root), 'utf8');
  expect(text).toContain(from);
  writeFileSync(MAP(root), text.replace(from, to));
};

/** A map where checkout has a report, which a person then edits by hand. */
async function edited() {
  const root = shop();
  await answerAll(root);
  await report(root, reportOf('checkout', { rules: [{ rule: 'Money is integer cents.', evidence: 'src/checkout/place.ts:1' }] }));
  edit(root, 'version: 1', '# kept by the team\nversion: 1');
  edit(root, 'Money is integer cents.', 'Money is whole cents.');
  edit(root, '- package-lock.json', '- package-lock.json\n  - hand.lock');
  edit(root, '- tests/checkout/**', '- tests/checkout/place.test.ts');
  writeFileSync(MAP(root), `${readFileSync(MAP(root), 'utf8')}x-team: core\n`);
  return root;
}

describe('a map that was edited by hand', () => {
  it('keeps every edit when another answer is saved or another area is reported', async () => {
    const root = await edited();
    await answer(root, 'product', 'A better shop.');
    expect((await report(root, reportOf('catalog'))).code).toBe(0);
    const text = readFileSync(MAP(root), 'utf8');
    for (const kept of ['# kept by the team', 'Money is whole cents.', '- hand.lock', '- tests/checkout/place.test.ts', 'x-team: core']) expect(text).toContain(kept);
    expect(mapOf(root).product).toBe('A better shop.');
    expect(mapOf(root).areas.map(({ id, does }) => [id, Boolean(does)])).toEqual([['checkout', true], ['catalog', true], ['rest', false]]);
  });

  it('is the truth about the areas: a report is taken for an area that was added by hand', async () => {
    const root = await edited();
    edit(root, 'areas:\n', 'areas:\n  - id: extra\n    paths:\n      - README.md\n');
    expect((await report(root, reportOf('extra'))).code).toBe(0);
    expect((await status(root)).areas.all).toContain('extra');
  });

  it('is told apart from the record in one line, and wins', async () => {
    const root = await edited();
    const { notes, areas } = await status(root);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/map\.yml wins/);
    expect(areas.all).toEqual(['checkout', 'catalog', 'rest']);
    expect(lines((await onboard(root, ['status'])).out).filter((line) => /map\.yml wins/.test(line))).toHaveLength(1);
  });

  it('is not a map without areas, even when the record has them', async () => {
    const root = await edited();
    rmSync(MAP(root));
    const result = await status(root);
    expect(result.questions.missing).toContain('areas');
    expect(result.notes).toHaveLength(1);
  });
});

describe('answering the areas again', () => {
  it('adds what the survey found to shared and removes nothing', async () => {
    const root = await edited();
    expect((await answer(root, 'areas', AREAS)).code).toBe(0);
    expect(mapOf(root).shared).toEqual(['package-lock.json', 'hand.lock']);
    edit(root, '- package-lock.json\n', '');
    await answer(root, 'areas', AREAS);
    expect(mapOf(root).shared).toEqual(['hand.lock', 'package-lock.json']);
  });

  it('prints what it drops, from the one place, and keeps the notes of the others', async () => {
    const root = await edited();
    await report(root, reportOf('catalog'));
    const result = await answer(root, 'areas', { areas: [{ id: 'checkout', paths: ['src/checkout/**'] }, { id: 'catalog', paths: ['src/catalog/**'] }], rest: true });
    expect(lines(result.out).filter((line) => line.startsWith('Dropped'))).toEqual(['Dropped the report of checkout: its paths changed. It has to be mapped again.']);
    expect(readFileSync(MAP(root), 'utf8')).toContain('x-team: core');
  });
});

describe('start', () => {
  it('refuses when onboarding.yml is missing and the map already has areas', async () => {
    const root = await edited();
    rmSync(join(root, '.loopwright/onboarding.yml'));
    const result = await onboard(root, ['start']);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^REFUSED start: .*git.*delete map\.yml/);
    expect(readFileSync(MAP(root), 'utf8')).toContain('x-team: core');
  });
});

describe('what is complete', () => {
  const ALL = { survey: '2026-01-02', interview: '2026-01-02', map: '2026-01-02', personas: '2026-01-02', check: '2026-01-02' };
  const forced = (root) => writeFileSync(join(root, '.loopwright/onboarding.yml'), `phases: ${JSON.stringify(ALL)}\nanswers: ${JSON.stringify(stateOf(root)?.answers ?? {})}\n`);

  it('is not, with five dates and no map.yml, a map of other areas, or no answers', async () => {
    const root = await edited();
    rmSync(MAP(root));
    forced(root);
    expect((await onboard(root, ['status'])).code).toBe(1);
    writeFileSync(MAP(root), 'version: 1\nareas:\n  - { id: other, paths: [src/**] }\n');
    expect((await onboard(root, ['status'])).code).toBe(1);
    const bare = shop();
    await onboard(bare, ['start']);
    writeFileSync(join(bare, '.loopwright/onboarding.yml'), `phases: ${JSON.stringify(ALL)}\n`);
    const result = await onboard(bare, ['status']);
    expect(result.code).toBe(1);
    expect((await status(bare)).phases.interview).toBeNull();
  });

  it('is, when the five dates hold now', async () => {
    const root = shop();
    await answerAll(root);
    for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area));
    await sendAll(root);
    await onboard(root, ['check']);
    expect((await onboard(root, ['status'])).code).toBe(0);
  });
});

describe('the phases', () => {
  it('are taken back when an area becomes missing, and when a question does', async () => {
    const root = shop({ '.loopwright/config.json': { collectors: { tests: { adapter: 'vitest' } } } });
    await answerAll(root);
    for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area));
    expect(stateOf(root).phases).toMatchObject({ interview: '2026-01-02', map: '2026-01-02' });
    await answer(root, 'areas', { areas: [...AREAS.areas, { id: 'docs', paths: ['README.md'] }], rest: true });
    expect(stateOf(root).phases.map).toBeUndefined();
    await report(root, reportOf('docs'));
    expect(stateOf(root).phases.map).toBe('2026-01-02');
    rmSync(join(root, '.loopwright/config.json'));
    await answer(root, 'product', 'Again.');
    expect(stateOf(root).phases.interview).toBeUndefined();
    expect((await status(root)).questions.missing).toEqual(['commands', 'shortcuts']);
  });
});
