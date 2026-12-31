import { describe, it, expect } from 'vitest';
import { answer, inNewProcess, mapOf, onboard, reportOf, shop, stateOf } from './onboard-support.mjs';

describe('reports that arrive at the same moment from different processes', () => {
  it('all survive, and the map phase closes once', { timeout: 30_000 }, async () => {
    const list = Array.from({ length: 8 }, (_, index) => ({ id: `part-${index}`, paths: [`src/p${index}/**`] }));
    const files = Object.fromEntries(list.map(({ id }, index) => [`src/p${index}/f.ts`, `export const ${id.replace('-', '_')} = 1;\n`]));
    const full = shop(files);
    await onboard(full, ['start']);
    expect((await answer(full, 'areas', { areas: list, rest: true })).code).toBe(0);
    const calls = [...list.map(({ id }) => id), 'rest'].map((id) => inNewProcess(full, ['map', '--input', '-'], reportOf(id)));
    expect((await Promise.all(calls)).map(({ code }) => code)).toEqual(Array(9).fill(0));
    expect(mapOf(full).areas.filter(({ does }) => does)).toHaveLength(9);
    expect(stateOf(full).phases.map).toBe('2026-01-02');
  });

  it('survive an answer that arrives with them', { timeout: 30_000 }, async () => {
    const root = shop();
    await onboard(root, ['start']);
    await answer(root, 'areas', { areas: [{ id: 'checkout', paths: ['src/checkout/**'] }, { id: 'catalog', paths: ['src/catalog/**'] }], rest: true });
    const calls = [
      inNewProcess(root, ['map', '--input', '-'], reportOf('checkout')),
      inNewProcess(root, ['map', '--input', '-'], reportOf('catalog')),
      inNewProcess(root, ['answer', 'product', '--input', '-'], 'A shop.'),
      inNewProcess(root, ['answer', 'never', '--input', '-'], ['Never twice.']),
    ];
    expect((await Promise.all(calls)).map(({ code }) => code)).toEqual([0, 0, 0, 0]);
    const map = mapOf(root);
    expect([map.product, map.never, map.areas.filter(({ does }) => does).length]).toEqual(['A shop.', ['Never twice.'], 2]);
    expect(Object.keys(stateOf(root).answers).sort()).toEqual(['areas', 'never', 'product']);
  });
});
