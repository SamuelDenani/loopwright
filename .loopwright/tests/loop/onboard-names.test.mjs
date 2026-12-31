import { describe, it, expect } from 'vitest';
import { foldName, resolveNames } from '../../loop/lib/names.mjs';
import { AREAS, answer, lines, mapOf, onboard, shop, stateOf } from './onboard-support.mjs';

const everyName = (map) => [map.coordinator, ...map.areas.flatMap(({ names }) => [names.builder, names.reviewer])];
const distinct = (names) => new Set(names.map(foldName)).size === names.length;

async function named(names) {
  const root = shop();
  await onboard(root, ['start']);
  await answer(root, 'areas', AREAS);
  const result = await answer(root, 'names', names);
  return { root, result };
}

describe('answer names', () => {
  it('keeps the names that were given, trimmed, and fills every blank so that all are different', async () => {
    const { root, result } = await named({ coordinator: ' Nora ', areas: { checkout: { builder: 'Vera' } } });
    expect(result.code).toBe(0);
    const map = mapOf(root);
    expect(map.coordinator).toBe('Nora');
    expect(map.areas[0].names.builder).toBe('Vera');
    expect(map.areas.map(({ id }) => id)).toEqual(['checkout', 'catalog', 'rest']);
    expect(map.areas.every(({ names }) => names.builder && names.reviewer)).toBe(true);
    expect(everyName(map)).toHaveLength(7);
    expect(distinct(everyName(map))).toBe(true);
  });

  it('gives the same names for the same input, in the order coordinator, then builder and reviewer of each area, rest last', async () => {
    const [first, second] = await Promise.all([named({}), named({})]);
    expect(everyName(mapOf(first.root))).toEqual(everyName(mapOf(second.root)));
    expect(stateOf(first.root).answers.names).toEqual(stateOf(second.root).answers.names);
    const [coordinator, builder] = everyName(mapOf(first.root));
    expect([coordinator, builder]).toEqual(['Akira', 'Inês']);
    expect(mapOf(first.root).areas[2].names).toEqual({ builder: 'Mira', reviewer: 'Yusuf' });
  });

  it('skips a built-in name that the person gave to somebody later in the order', async () => {
    const first = await named({});
    const taken = mapOf(first.root).areas[2].names.reviewer;
    const second = await named({ areas: { rest: { reviewer: taken } } });
    const map = mapOf(second.root);
    expect(map.areas[2].names.reviewer).toBe(taken);
    expect(distinct(everyName(map))).toBe(true);
  });

});

describe('answer names, what it refuses', () => {
  it('refuses a repeated name, whatever the case or the accents, and names both places', async () => {
    const { result, root } = await named({ coordinator: 'Inês', areas: { checkout: { builder: 'ines' }, catalog: { reviewer: 'INES ' } } });
    expect(result.code).toBe(1);
    expect(lines(result.out).filter((line) => line.startsWith('REFUSED names:'))).toHaveLength(2);
    expect(result.out).toContain('names.areas.checkout.builder');
    expect(result.out).toContain('names.coordinator');
    expect(result.out).toContain('names.areas.catalog.reviewer');
    expect(mapOf(root).coordinator).toBe('');
  });

  it('refuses a name that is not one short line of plain text', async () => {
    const { result } = await named({ coordinator: 'x'.repeat(41), areas: { checkout: { builder: 'Ve\nra', reviewer: '**Otto**' } } });
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/names\.coordinator.*40/);
    expect(result.out).toMatch(/names\.areas\.checkout\.builder.*one line/);
    expect(result.out).toMatch(/names\.areas\.checkout\.reviewer.*markup/);
  });

  it('refuses a name with a line or paragraph separator, as with a new line', async () => {
    const { result } = await named({ coordinator: 'No\u2028ra', areas: { checkout: { builder: 'Ve\u2029ra' } } });
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/names\.coordinator.*one line/);
    expect(result.out).toMatch(/names\.areas\.checkout\.builder.*one line/);
  });

  it('never renames anybody: a blank keeps the name', async () => {
    const { root } = await named({ coordinator: 'Nora', areas: { checkout: { builder: 'Vera', reviewer: 'Otto' } } });
    const before = everyName(mapOf(root));
    await answer(root, 'names', { coordinator: '', areas: { checkout: { builder: '' } } });
    expect(everyName(mapOf(root))).toEqual(before);
  });
});

describe('answer areas after the names', () => {
  it('names the new area and leaves every other name where it was', async () => {
    const root = shop({ 'src/loyalty/points.ts': 'export const points = 0;\n' });
    await onboard(root, ['start']);
    await answer(root, 'areas', AREAS);
    await answer(root, 'names', { coordinator: 'Nora', areas: { checkout: { builder: 'Vera', reviewer: 'Otto' } } });
    const before = mapOf(root);
    const wider = { areas: [...AREAS.areas, { id: 'loyalty', paths: ['src/loyalty/**'] }], rest: true };
    expect((await answer(root, 'areas', wider)).code).toBe(0);
    const after = mapOf(root);
    expect(after.coordinator).toBe('Nora');
    for (const { id, names } of before.areas) expect(after.areas.find((area) => area.id === id).names).toEqual(names);
    const loyalty = after.areas.find(({ id }) => id === 'loyalty');
    expect(loyalty.names.builder && loyalty.names.reviewer).toBeTruthy();
    expect(distinct(everyName(after))).toBe(true);
    expect(stateOf(root).answers.names.areas.loyalty).toEqual(loyalty.names);
  });

  it('does not make names up before the names were answered', async () => {
    const root = shop();
    await onboard(root, ['start']);
    await answer(root, 'areas', AREAS);
    expect(mapOf(root).areas[0].names).toBeUndefined();
  });
});

describe('resolveNames when the built-in list runs out', () => {
  const big = { coordinator: '', areas: Array.from({ length: 70 }, (_, index) => ({ id: `a${index}`, paths: [`a${index}/**`] })) };

  it('carries on, always different, and the same each time', () => {
    const first = resolveNames(big, {});
    expect(first.problems).toEqual([]);
    const names = [first.value.coordinator, ...Object.values(first.value.areas).flatMap(({ builder, reviewer }) => [builder, reviewer])];
    expect(names).toHaveLength(141);
    expect(distinct(names)).toBe(true);
    expect(names.every((name) => name.length <= 40 && !/\n/.test(name))).toBe(true);
    expect(resolveNames(big, {})).toEqual(first);
  });
});
