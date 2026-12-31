import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAP, answer, answerAll, edit, edited, lines, mapOf, onboard, report, reportOf, shop, stateOf, status } from './onboard-support.mjs';

describe('a question whose part is gone from map.yml', () => {
  it('is missing again, and status exits 1 and names it', async () => {
    const root = shop();
    await answerAll(root);
    for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area));
    expect((await onboard(root, ['status'])).code).toBe(1);
    edit(root, 'never:\n  - A paid order is never charged twice.\n', '');
    const result = await status(root);
    expect(result.questions.missing).toEqual(['never']);
    expect(result.next).toMatchObject({ action: 'answer', key: 'never' });
    expect(result.phases.interview).toBeNull();
    expect((await onboard(root, ['status'])).code).toBe(1);
  });

  it('does not stop an area list that differs from the record: map.yml wins, with a note', async () => {
    const root = await edited();
    for (const area of ['catalog', 'rest']) await report(root, reportOf(area));
    writeFileSync(join(root, '.loopwright/onboarding.yml'), `phases: ${JSON.stringify({ survey: 'a', interview: 'a', map: 'a', personas: 'a', check: 'a' })}\nanswers: ${JSON.stringify(stateOf(root).answers)}\n`);
    const result = await status(root);
    expect(result.complete).toBe(true);
    expect(result.notes).toHaveLength(1);
    expect((await onboard(root, ['status'])).code).toBe(0);
  });
});

describe('the names, answered again with fewer', () => {
  it('leave the map saying what the answer says, and print what they dropped', async () => {
    const root = shop();
    await answerAll(root);
    await answer(root, 'names', { coordinator: 'Nora', areas: { checkout: { builder: 'Vera', reviewer: 'Otto' }, catalog: { builder: 'Ines', reviewer: 'Joao' } } });
    const result = await answer(root, 'names', { coordinator: 'Nora', areas: { checkout: { builder: 'Vera', reviewer: 'Otto' } } });
    expect(result.out).toMatch(/Dropped the names of catalog/);
    expect(mapOf(root).areas.map(({ id, names }) => [id, Boolean(names)])).toEqual([['checkout', true], ['catalog', false], ['rest', false]]);
  });
});

describe('answering the areas with other paths', () => {
  it('says which areas changed their paths, with a report or without', async () => {
    const root = shop();
    await answerAll(root);
    await report(root, reportOf('checkout'));
    const result = await answer(root, 'areas', { areas: [{ id: 'checkout', paths: ['src/checkout/**'] }, { id: 'catalog', paths: ['src/catalog/list.ts', 'src/catalog/price.ts'] }], rest: true });
    expect(lines(result.out)).toEqual(expect.arrayContaining(['Changed the paths of checkout.', 'Changed the paths of catalog.']));
  });
});

describe('writing map.yml', () => {
  it('shows no line that nobody changed: flow lists are not padded, and the line ending stays', async () => {
    const root = shop();
    await answerAll(root);
    const text = readFileSync(MAP(root), 'utf8').replace(/\n/g, '\r\n');
    writeFileSync(MAP(root), `${text}x-list: [a, b]\r\n`);
    await answer(root, 'product', 'Again.');
    const written = readFileSync(MAP(root), 'utf8');
    expect(written).toContain('x-list: [a, b]');
    expect(written).not.toMatch(/(?<!\r)\n/);
  });
});
