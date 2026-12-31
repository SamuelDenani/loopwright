/** `loop onboard refresh <area>`: one area is asked for again, in the usual order, and nothing else is lost. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MAP, mapOf, onboard, report, reportOf, shop, stateOf, status } from './onboard-support.mjs';
import { PASSING, check, edit, mappedShop, nameOf, personaOf, personaPath, read, send, sendAll } from './personas-support.mjs';

const refresh = (root, ...args) => onboard(root, ['refresh', ...args]);

/** An onboarded shop with every persona on disk. */
async function complete() {
  const root = await mappedShop();
  await check(root);
  await sendAll(root);
  expect((await onboard(root, ['status'])).code).toBe(0);
  return root;
}

describe('refresh', () => {
  it('asks for that area alone, and loses nothing', async () => {
    const root = await complete();
    const before = readFileSync(MAP(root), 'utf8');
    const result = await refresh(root, 'checkout');
    expect(result.code).toBe(0);
    expect(readFileSync(MAP(root), 'utf8')).toBe(before);
    const now = await status(root);
    expect(now.areas).toMatchObject({ missing: ['checkout'], mapped: ['catalog', 'rest'] });
    expect(now.next).toEqual({ phase: 'map', action: 'map', areas: ['checkout'] });
    expect(now.complete).toBe(false);
    expect(stateOf(root).written['checkout/builder']).toBeTruthy();
  });

  it('says the same when it is run twice', async () => {
    const root = await complete();
    const first = await refresh(root, 'checkout');
    expect((await refresh(root, 'checkout')).out).toBe(first.out);
    expect(stateOf(root).refresh).toEqual({ checkout: ['report', 'builder', 'reviewer'] });
  });

  it('asks for the report, then the check, then the two personas of the area, and then it is complete', async () => {
    const root = await complete();
    await refresh(root, 'checkout');
    expect((await report(root, reportOf('checkout', { test: PASSING.checkout }))).code).toBe(0);
    expect((await status(root)).next).toEqual({ phase: 'check', action: 'check' });
    expect((await check(root)).code).toBe(0);
    expect((await status(root)).next).toEqual({ phase: 'personas', action: 'personas' });
    expect((await status(root)).personas.missing).toEqual([{ area: 'checkout', role: 'builder' }, { area: 'checkout', role: 'reviewer' }]);
    expect((await send(root, personaOf(root, 'checkout', 'builder'))).code).toBe(0);
    expect((await status(root)).personas.missing).toEqual([{ area: 'checkout', role: 'reviewer' }]);
    expect((await send(root, personaOf(root, 'checkout', 'reviewer'))).code).toBe(0);
    expect((await onboard(root, ['status'])).code).toBe(0);
    expect(stateOf(root).refresh).toBeUndefined();
  });

  it('keeps the old report in the map until the new one replaces it', async () => {
    const root = await complete();
    await refresh(root, 'catalog');
    expect(mapOf(root).areas.find(({ id }) => id === 'catalog').does).toBe('catalog does its part.');
    await report(root, reportOf('catalog', { does: 'Lists what is for sale.' }));
    expect(mapOf(root).areas.find(({ id }) => id === 'catalog').does).toBe('Lists what is for sale.');
  });

});

describe('refresh and the personas', () => {
  it('keeps a persona that was changed by hand, with the proposal beside it', async () => {
    const root = await complete();
    edit(root);
    await refresh(root, 'checkout');
    await report(root, reportOf('checkout', { test: PASSING.checkout }));
    await check(root);
    const sent = await send(root, personaOf(root, 'checkout', 'builder', 'A new thing.'));
    expect(sent.out).toContain('was edited by hand, so it is kept');
    expect(read(root, personaPath('checkout', 'builder'))).toContain('Edited by hand.');
    expect(read(root, personaPath('checkout', 'builder', 'proposed.md'))).toContain('A new thing.');
    expect((await status(root)).personas.missing).toEqual([{ area: 'checkout', role: 'reviewer' }]);
    await send(root, personaOf(root, 'checkout', 'reviewer'));
    const done = await status(root);
    expect(done.complete).toBe(true);
    expect(done.personas.proposals).toEqual([{ area: 'checkout', role: 'builder', file: expect.any(String) }]);
  });

});

describe('refresh, for what it leaves alone and refuses', () => {
  it('does not rename anybody', async () => {
    const root = await complete();
    const names = nameOf(root, 'checkout', 'builder');
    await refresh(root, 'checkout');
    expect(nameOf(root, 'checkout', 'builder')).toBe(names);
  });

  it('keeps what an earlier refresh asked for when another area is refreshed', async () => {
    const root = await complete();
    await refresh(root, 'checkout');
    await refresh(root, 'catalog');
    expect((await status(root)).areas.missing).toEqual(['checkout', 'catalog']);
    expect(stateOf(root).refresh).toEqual({ checkout: ['report', 'builder', 'reviewer'], catalog: ['report', 'builder', 'reviewer'] });
  });

  it('refreshes rest like any other area', async () => {
    const root = await complete();
    expect((await refresh(root, 'rest')).code).toBe(0);
    expect((await status(root)).areas.missing).toEqual(['rest']);
  });

  it('refuses an area that does not exist, and lists the areas', async () => {
    const root = await complete();
    const result = await refresh(root, 'billing');
    expect(result.code).toBe(1);
    expect(result.out).toBe('REFUSED refresh: no area "billing"; the areas are checkout, catalog, rest');
    expect(stateOf(root).refresh).toBeUndefined();
  });

  it('refuses before onboarding was started, and wants exactly one area', async () => {
    const root = await complete();
    expect((await refresh(root)).code).toBe(2);
    expect((await refresh(root, 'a', 'b')).code).toBe(2);
    expect((await refresh(shop(), 'checkout')).out).toContain('onboarding was not started');
  });

  it('asks again for the check of that area alone', async () => {
    const root = await complete();
    await refresh(root, 'catalog');
    expect((await status(root)).check.changed).toEqual(['catalog']);
  });
});
