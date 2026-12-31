/** `loop onboard add <path> [--id <id>]`: a new area, with the others gaining only their relations to it. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAP, mapOf, onboard, reportOf, shop, stateOf, status } from './onboard-support.mjs';
import { PASSING, check, mappedShop, personaOf, send, sendAll } from './personas-support.mjs';
import { git, writeFiles } from './support.mjs';

const BILLING = { 'src/billing/invoice.ts': 'export const invoice = 1;\n', 'src/billing/tax.ts': 'export const tax = 2;\n' };
const add = (root, ...args) => onboard(root, ['add', ...args]);
const areaOf = (root, id) => mapOf(root).areas.find((area) => area.id === id);

/** An onboarded shop, every persona on disk, and a folder that no area covers. */
async function complete() {
  const root = await mappedShop(BILLING);
  git(root, 'add', '-A');
  await check(root);
  await sendAll(root);
  expect((await onboard(root, ['status'])).code).toBe(0);
  return root;
}

describe('add', () => {
  it('puts the new area before rest, names it from the list, and renames nobody', async () => {
    const root = await complete();
    const before = mapOf(root);
    const result = await add(root, 'src/billing/**');
    expect(result.code).toBe(0);
    const map = mapOf(root);
    expect(map.areas.map(({ id }) => id)).toEqual(['checkout', 'catalog', 'billing', 'rest']);
    expect(areaOf(root, 'billing').paths).toEqual(['src/billing/**']);
    const names = map.areas.flatMap(({ names: who }) => [who.builder, who.reviewer]);
    expect(new Set(names).size).toBe(names.length);
    for (const id of ['checkout', 'catalog', 'rest']) expect(areaOf(root, id).names).toEqual(before.areas.find((area) => area.id === id).names);
    expect(map.coordinator).toBe(before.coordinator);
  });

  it('asks for its report, its check and its two personas, as a refresh does', async () => {
    const root = await complete();
    await add(root, 'src/billing/**', '--id', 'bills');
    const now = await status(root);
    expect(now.areas.missing).toEqual(['bills']);
    expect(now.next).toEqual({ phase: 'map', action: 'map', areas: ['bills'] });
    expect(now.notes).toEqual([]);
    expect(stateOf(root).answers.areas.areas.map(({ id }) => id)).toContain('bills');
    await onboard(root, ['map', '--input', '-'], reportOf('bills', { test: PASSING.catalog }));
    expect((await check(root)).code).toBe(0);
    for (const role of ['builder', 'reviewer']) expect((await send(root, personaOf(root, 'bills', role))).code).toBe(0);
    expect((await onboard(root, ['status'])).code).toBe(0);
  });

  it('writes the new area in the list of CLAUDE.md', async () => {
    const root = await complete();
    await add(root, 'src/billing/**');
    expect(readFileSync(join(root, 'CLAUDE.md'), 'utf8')).toContain('- `billing`: src/billing/**. Builder: ');
  });

  it('takes the id from the folder when none is given', async () => {
    const root = await complete();
    expect((await add(root, 'src/billing/**')).out).toContain('billing');
    expect(areaOf(root, 'billing')).toBeDefined();
  });

});

describe('add, when it refuses', () => {
  it('refuses a path that overlaps an area, and says which', async () => {
    const root = await complete();
    writeFiles(root, { 'src/checkout/deep/x.ts': 'export const x = 1;\n' });
    git(root, 'add', '-A');
    const result = await add(root, 'src/checkout/deep/**', '--id', 'deep');
    expect(result.code).toBe(1);
    expect(result.out).toBe('REFUSED add: checkout (src/checkout/**) and deep (src/checkout/deep/**) overlap: a file belongs to one area');
    expect(areaOf(root, 'deep')).toBeUndefined();
  });

  it('refuses a form that is not allowed, an untracked path, and an id that is taken or not an id', async () => {
    const root = await complete();
    expect((await add(root, 'src/*/**')).out).toMatch(/REFUSED add: .*only `dir\/\*\*` or one file is allowed/);
    expect((await add(root, 'src/nothing/**')).out).toBe('REFUSED add: src/nothing/**: no tracked file matches it');
    expect((await add(root, 'src/billing/**', '--id', 'checkout')).out).toBe('REFUSED add: id "checkout" is already an area; --id gives this one another');
    expect((await add(root, 'src/checkout/**')).out).toContain('id "checkout" is already an area');
    expect((await add(root, 'src/billing/**', '--id', 'rest')).out).toContain('id "rest" is taken');
    expect((await add(root, 'src/billing/**', '--id', 'Big Bill')).out).toContain('lower-case letters, digits and -');
    expect(mapOf(root).areas.map(({ id }) => id)).toEqual(['checkout', 'catalog', 'rest']);
  });

  it('wants a path, and onboarding started', async () => {
    const root = await complete();
    expect((await add(root)).code).toBe(2);
    expect((await add(root, 'a', 'b')).code).toBe(2);
    expect((await add(shop(), 'src/checkout/**')).out).toContain('onboarding was not started');
  });

  it('leaves map.yml as it was when it refuses', async () => {
    const root = await complete();
    const before = readFileSync(MAP(root), 'utf8');
    await add(root, 'src/nothing/**');
    expect(readFileSync(MAP(root), 'utf8')).toBe(before);
  });
});
