/** After `add`: what is asked for, for the new area, for rest and for the scan of the others, and what `status` says of it. */
import { describe, it, expect } from 'vitest';
import { onboard, reportOf, stateOf, status } from './onboard-support.mjs';
import { PASSING, check, mappedShop, personaOf, send, sendAll } from './personas-support.mjs';
import { git } from './support.mjs';

const BILLING = { 'src/billing/invoice.ts': 'export const invoice = 1;\n' };
const ALL = ['report', 'builder', 'reviewer'];
const relationsOf = (area) => ({ area, relations: [] });

async function added() {
  const root = await mappedShop(BILLING);
  git(root, 'add', '-A');
  await check(root);
  await sendAll(root);
  const result = await onboard(root, ['add', 'src/billing/**']);
  return { root, result };
}

describe('after add', () => {
  it('asks for the new area and for rest, whose files may have left it, and says why', async () => {
    const { root, result } = await added();
    expect(result.out).toContain('rest is asked for again too: files that it held may now belong to billing, so its report and its personas may be wrong.');
    const now = await status(root);
    expect(now.areas.missing).toEqual(['billing', 'rest']);
    expect(now.next).toEqual({ phase: 'map', action: 'map', areas: ['billing', 'rest'], rest: expect.anything() });
    expect(now.refresh).toEqual({ billing: ALL, rest: ALL, checkout: ['links:billing'], catalog: ['links:billing'] });
  });

  it('asks for the scan of each other area, after their reports and before the check, and lists it', async () => {
    const { root } = await added();
    for (const area of ['billing', 'rest']) await onboard(root, ['map', '--input', '-'], reportOf(area, { test: PASSING.catalog }));
    const now = await status(root);
    expect(now.next).toEqual({ phase: 'map', action: 'links', scans: [{ area: 'checkout', to: 'billing' }, { area: 'catalog', to: 'billing' }] });
    expect(now.areas.scans).toEqual(now.next.scans);
    expect(now.phases.map).toBeNull();
    const text = (await onboard(root, ['status'])).out;
    expect(text).toContain('map        not done: 4 of 4 areas mapped (to scan for references to billing: checkout, catalog)');
    expect(text).toContain('Next: look for references to billing in checkout, catalog, and send each with loop onboard map --links billing --input <file|->');
  });

  it('is complete once each scan came, the check ran and the personas are written', async () => {
    const { root } = await added();
    for (const area of ['billing', 'rest']) await onboard(root, ['map', '--input', '-'], reportOf(area, { test: PASSING.catalog }));
    for (const area of ['checkout', 'catalog']) expect((await onboard(root, ['map', '--links', 'billing', '--input', '-'], relationsOf(area))).code).toBe(0);
    expect((await status(root)).next).toEqual({ phase: 'check', action: 'check' });
    expect((await check(root)).code).toBe(0);
    for (const area of ['billing', 'rest']) for (const role of ['builder', 'reviewer']) await send(root, personaOf(root, area, role));
    expect((await onboard(root, ['status'])).code).toBe(0);
    expect(stateOf(root).refresh).toBeUndefined();
  });
});

describe('status during a refresh', () => {
  it('says which areas, and what is left of each', async () => {
    const { root } = await added();
    await onboard(root, ['map', '--input', '-'], reportOf('billing', { test: PASSING.catalog }));
    expect((await onboard(root, ['status'])).out).toContain('Refresh under way: billing still needs its builder persona, its reviewer persona; rest still needs its report, its builder persona, its reviewer persona; checkout, catalog still need to be scanned for references to billing.');
  });

  it('says nothing of it when there is none, and for an area that was refreshed on its own', async () => {
    const root = await mappedShop();
    await check(root);
    await sendAll(root);
    expect((await onboard(root, ['status'])).out).not.toContain('Refresh under way');
    await onboard(root, ['refresh', 'catalog']);
    expect((await onboard(root, ['status'])).out).toContain('Refresh under way: catalog still needs its report, its builder persona, its reviewer persona.');
  });

  it('keeps what a refresh of a second area asked for, and what a scan still owes', async () => {
    const { root } = await added();
    await onboard(root, ['refresh', 'checkout']);
    await onboard(root, ['refresh', 'catalog']);
    expect((await status(root)).refresh).toEqual({ billing: ALL, rest: ALL, checkout: [...ALL, 'links:billing'], catalog: [...ALL, 'links:billing'] });
  });
});
