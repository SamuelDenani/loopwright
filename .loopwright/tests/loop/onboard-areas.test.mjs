import { describe, it, expect } from 'vitest';
import { AREAS, answer, lines, mapOf, onboard, report, reportOf, shop, stateOf } from './onboard-support.mjs';

const started = async (extra) => {
  const root = shop(extra);
  await onboard(root, ['start']);
  return root;
};
const areas = (list, rest = true) => ({ areas: list, rest });
const ONE = { id: 'checkout', paths: ['src/checkout/**'] };
const OTHER = { id: 'catalog', paths: ['src/catalog/**'] };

describe('confirming the areas', () => {
  it('keeps them, with the paths written the one way, and adds rest with no path', async () => {
    const root = await started();
    const result = await answer(root, 'areas', areas([{ id: 'checkout', paths: ['./src/checkout/**', 'tests/checkout/**'] }, OTHER]));
    expect(result.code).toBe(0);
    expect(stateOf(root).answers.areas.areas[0].paths).toEqual(['src/checkout/**', 'tests/checkout/**']);
    expect(mapOf(root).areas.map(({ id, paths }) => [id, paths])).toEqual([
      ['checkout', ['src/checkout/**', 'tests/checkout/**']], ['catalog', ['src/catalog/**']], ['rest', []],
    ]);
  });

  it('has no rest when an area covers the whole repo', async () => {
    const root = await started();
    expect((await answer(root, 'areas', areas([{ id: 'main', paths: ['**'] }], false))).code).toBe(0);
    expect(mapOf(root).areas.map(({ id }) => id)).toEqual(['main']);
  });

  it('refuses two areas that claim the same path, and names both', async () => {
    const root = await started();
    const result = await answer(root, 'areas', areas([ONE, { id: 'sales', paths: ['src/checkout/place.ts', 'src/catalog/**'] }, OTHER]));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^REFUSED areas: checkout \(src\/checkout\/\*\*\) and sales \(src\/checkout\/place\.ts\) overlap/m);
    expect(result.out).toMatch(/sales \(src\/catalog\/\*\*\) and catalog \(src\/catalog\/\*\*\) overlap/);
    expect(stateOf(root).answers).toEqual({});
  });

  it('lists the source files that no area covers, and accepts once the answer sends them to rest', async () => {
    const root = await started({ 'scripts/seed.ts': 'export {};\n', 'tools/gen.ts': 'export {};\n' });
    const input = areas([ONE, OTHER], false);
    const result = await answer(root, 'areas', input);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^REFUSED areas: .*rest/);
    for (const file of ['scripts/seed.ts', 'tools/gen.ts', 'tests/checkout/place.test.ts']) expect(result.out).toContain(`  ${file}`);
    expect(result.out).not.toContain('README.md');
    expect(result.out).toMatch(/\d+ source files and \d+ test file/);
    expect(result.out).toMatch(/^test files:\n {2}tests\/checkout\/place\.test\.ts/m);
    expect((await answer(root, 'areas', { ...input, rest: true })).code).toBe(0);
  });
});

describe('an area that is not valid', () => {
  it.each([
    ['an id with a capital', [{ id: 'Checkout', paths: ['src/checkout/**'] }], /id "Checkout"/],
    ['the id rest', [{ id: 'rest', paths: ['src/checkout/**'] }], /id "rest"/],
    ['a repeated id', [ONE, { id: 'checkout', paths: ['src/catalog/**'] }], /id "checkout" is used twice/],
    ['a path that is not allowed', [{ id: 'a', paths: ['src/*.ts'] }], /src\/\*\.ts/],
    ['a path that matches no tracked file', [{ id: 'a', paths: ['src/billing/**'] }], /src\/billing\/\*\*: no tracked file/],
    ['no path', [{ id: 'a', paths: [] }], /a: .*path/],
    ['an unknown field', [{ id: 'a', paths: ['src/**'], path: 'x' }], /unknown field "path"/],
  ])('is refused: %s', async (_, list, message) => {
    const root = await started();
    const result = await answer(root, 'areas', areas(list));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(message);
    expect(lines(result.out).every((line) => line.startsWith('REFUSED areas: ') || line.startsWith('  '))).toBe(true);
  });
});

describe('confirming the areas again', () => {
  const mapped = async () => {
    const root = await started();
    await answer(root, 'areas', AREAS);
    await answer(root, 'names', { coordinator: '', areas: { checkout: { builder: 'Vera', reviewer: 'Otto' }, catalog: { builder: 'Ines', reviewer: 'Joao' } } });
    for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area));
    return root;
  };

  it('drops the reports of the areas whose paths changed or that are gone, says so, and keeps the others', async () => {
    const root = await mapped();
    const result = await answer(root, 'areas', areas([{ id: 'checkout', paths: ['src/checkout/**'] }, { id: 'billing', paths: ['src/catalog/**'] }]));
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/Dropped the report of checkout: its paths changed/);
    expect(result.out).toMatch(/Dropped the report of catalog: .*gone/);
    const map = mapOf(root);
    expect(map.areas.map(({ id, does }) => [id, does])).toEqual([['checkout', undefined], ['billing', undefined], ['rest', 'rest does its part.']]);
    const named = stateOf(root).answers.names.areas;
    expect(Object.keys(named)).toEqual(['checkout', 'billing', 'rest']);
    expect(named.checkout).toEqual({ builder: 'Vera', reviewer: 'Otto' });
    expect(result.out).toMatch(/names of catalog/);
  });

  it('drops nothing when the answer is the same', async () => {
    const root = await mapped();
    const result = await answer(root, 'areas', AREAS);
    expect(result.out).not.toMatch(/Dropped/);
    expect(mapOf(root).areas.every(({ does }) => does)).toBe(true);
  });
});
