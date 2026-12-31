/** `loop onboard map --links <area>`: the report of a scan of another area, which may only add relations to the new one. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MAP, edit, mapOf, onboard, reportOf } from './onboard-support.mjs';
import { check, mappedShop } from './personas-support.mjs';
import { git } from './support.mjs';


const links = (root, to, value) => onboard(root, ['map', '--links', to, '--input', '-'], value);
const toBilling = (extra = {}) => ({ to: 'billing', type: 'consumes', detail: 'It asks for the tax.', evidence: 'src/checkout/totals.ts:1', ...extra });
const areaOf = (root, id) => mapOf(root).areas.find((area) => area.id === id);

async function added() {
  const root = await mappedShop({ 'src/billing/tax.ts': 'export const tax = 2;\n' });
  git(root, 'add', '-A');
  await check(root);
  await onboard(root, ['add', 'src/billing/**']);
  return root;
}

describe('map --links, which only adds', () => {
  const byHand = '{ to: billing, type: shares-infra, detail: By hand., evidence: src/checkout/totals.ts:1, saw: "x" }';

  it('keeps a relation that a person wrote by hand, and one of another type to the same area', async () => {
    const root = await added();
    edit(root, 'relations: []', `relations:\n      - ${byHand}`);
    await links(root, 'billing', { area: 'checkout', relations: [toBilling()] });
    expect(areaOf(root, 'checkout').relations.map(({ type, detail }) => [type, detail])).toEqual([['shares-infra', 'By hand.'], ['consumes', 'It asks for the tax.']]);
  });

  it('updates only the evidence of the relation of the same type and target, and removes nothing', async () => {
    const root = await added();
    await links(root, 'billing', { area: 'checkout', relations: [toBilling(), toBilling({ type: 'imports', detail: 'It imports it.' })] });
    await links(root, 'billing', { area: 'checkout', relations: [toBilling({ detail: 'It asks for the tax and the fee.', evidence: 'src/checkout/place.ts:1' })] });
    expect(areaOf(root, 'checkout').relations.map(({ type, detail, evidence }) => [type, detail, evidence])).toEqual([
      ['consumes', 'It asks for the tax.', 'src/checkout/place.ts:1'], ['imports', 'It imports it.', 'src/checkout/totals.ts:1'],
    ]);
    await links(root, 'billing', { area: 'checkout', relations: [] });
    expect(areaOf(root, 'checkout').relations).toHaveLength(2);
  });

  it('keeps a comment inside the list and the other keys of the entry that it updates, and says what it replaced', async () => {
    const root = await added();
    edit(root, 'relations: []', 'relations:\n      # by a person\n      - { to: billing, type: consumes, detail: By hand., evidence: src/checkout/place.ts:3, note: mine }');
    const result = await links(root, 'billing', { area: 'checkout', relations: [toBilling(), toBilling({ type: 'imports', detail: 'New.' })] });
    expect(readFileSync(MAP(root), 'utf8')).toContain('# by a person');
    expect(areaOf(root, 'checkout').relations).toEqual([
      { to: 'billing', type: 'consumes', detail: 'By hand.', evidence: 'src/checkout/totals.ts:1', note: 'mine', saw: 'import { Cents } from "./place";' },
      expect.objectContaining({ type: 'imports', detail: 'New.' }),
    ]);
    expect(result.out).toContain('Added 1, updated the evidence of 1 (consumes billing: src/checkout/place.ts:3 -> src/checkout/totals.ts:1).');
  });
});

describe('map --links', () => {
  it('adds the relations to the new area, with the line that was seen, and keeps the others', async () => {
    const root = await added();
    await onboard(root, ['map', '--input', '-'], reportOf('checkout', { test: { run: 'true' }, relations: [{ to: 'catalog', type: 'imports', detail: 'Prices.', evidence: 'src/checkout/totals.ts:1' }] }));
    const result = await links(root, 'billing', { area: 'checkout', relations: [toBilling()] });
    expect(result.code).toBe(0);
    expect(areaOf(root, 'checkout').relations).toEqual([
      expect.objectContaining({ to: 'catalog' }),
      { to: 'billing', type: 'consumes', detail: 'It asks for the tax.', evidence: 'src/checkout/totals.ts:1', saw: 'import { Cents } from "./place";' },
    ]);
  });

  it('changes nothing when it is sent twice, and says so', async () => {
    const root = await added();
    expect((await links(root, 'billing', { area: 'checkout', relations: [toBilling()] })).out).toContain('Added 1, updated the evidence of 0.');
    expect((await links(root, 'billing', { area: 'checkout', relations: [toBilling()] })).out).toContain('Added 0, updated the evidence of 0.');
    expect(areaOf(root, 'checkout').relations).toHaveLength(1);
  });

  it('refuses a relation to another area, any other field, an area that is the new one, and a line that is not there', async () => {
    const root = await added();
    const refused = (value) => links(root, 'billing', value);
    expect((await refused({ area: 'checkout', relations: [toBilling({ to: 'catalog' })] })).out).toContain('only relations to billing are taken here');
    expect((await refused({ area: 'checkout', does: 'Changed.', relations: [] })).out).toContain('unknown field "does"');
    expect((await refused({ area: 'billing', relations: [] })).out).toContain('billing is the area that the relations point to');
    expect((await refused({ area: 'checkout', relations: [toBilling({ evidence: 'src/checkout/totals.ts:99' })] })).out).toContain('no line 99');
    expect((await refused({ area: 'checkout' })).out).toContain('relations must be a list');
    expect((await links(root, 'nothing', { area: 'checkout', relations: [] })).out).toContain('no area "nothing"');
    expect(areaOf(root, 'checkout').relations).toEqual([]);
  });

  it('changes nothing else of the area, and nothing of the others', async () => {
    const root = await added();
    await onboard(root, ['map', '--input', '-'], reportOf('catalog', { test: { run: 'true' } }));
    const before = areaOf(root, 'catalog');
    await links(root, 'billing', { area: 'checkout', relations: [toBilling()] });
    expect(areaOf(root, 'catalog')).toEqual(before);
    expect(areaOf(root, 'checkout').does).toBe('checkout does its part.');
  });
});
