/** An area that was added and then taken out, or renamed, leaves nothing behind in what a refresh and its scans ask for. */
import { describe, it, expect } from 'vitest';
import { AREAS, answer, onboard, reportOf, stateOf, status } from './onboard-support.mjs';
import { writeYaml } from '../../loop/lib/files.mjs';
import { PASSING, check, mappedShop, personaOf, send, sendAll } from './personas-support.mjs';
import { git } from './support.mjs';
import { join } from 'node:path';

const BILLING = { 'src/billing/invoice.ts': 'export const invoice = 1;\n' };
const WITH = { ...AREAS, areas: [...AREAS.areas, { id: 'billing', paths: ['src/billing/**'] }] };

async function added() {
  const root = await mappedShop(BILLING);
  git(root, 'add', '-A');
  await check(root);
  await sendAll(root);
  await onboard(root, ['add', 'src/billing/**']);
  return root;
}

/** Status in text and in JSON, which must say the same thing about what is left. */
async function standing(root) {
  const json = await status(root);
  const text = await onboard(root, ['status']);
  return { json, text: text.out, code: text.code };
}

describe('an area that was added and then taken out', () => {
  it('takes its scans and its own entry with it, and `next`, `status` and `status --json` agree', async () => {
    const root = await added();
    expect((await answer(root, 'areas', AREAS)).code).toBe(0);
    expect(stateOf(root).refresh).toEqual({ rest: ['report', 'builder', 'reviewer'] });
    const now = await standing(root);
    expect(now.json.areas.scans).toEqual([]);
    expect(now.json.next).toEqual({ phase: 'map', action: 'map', areas: ['rest'], rest: expect.anything() });
    expect(now.text).not.toContain('billing');
    await onboard(root, ['map', '--input', '-'], reportOf('rest', { test: PASSING.catalog }));
    expect((await check(root)).code).toBe(0);
    for (const role of ['builder', 'reviewer']) await send(root, personaOf(root, 'rest', role));
    const done = await standing(root);
    expect([done.code, done.json.complete, done.json.next]).toEqual([0, true, null]);
    expect(done.text).toContain('Onboarding is complete.');
    expect(stateOf(root).refresh).toBeUndefined();
  });

  it('does not strand a repo that the old CLI left like that, and answering the areas again cleans the file', async () => {
    const root = await added();
    const path = join(root, '.loopwright/onboarding.yml');
    const left = stateOf(root).refresh;
    await answer(root, 'areas', AREAS);
    writeYaml(path, { ...stateOf(root), refresh: left });
    const now = await standing(root);
    expect(now.json.areas.scans).toEqual([]);
    expect(now.text).not.toContain('scanned for references to billing');
    expect(now.json.next.areas).toEqual(['rest']);
    await answer(root, 'areas', AREAS);
    expect(stateOf(root).refresh).toEqual({ rest: ['report', 'builder', 'reviewer'] });
  });
});

describe('an area that was renamed', () => {
  it('does not leave the scans or the entry of its old id', async () => {
    const root = await added();
    const renamed = { ...WITH, areas: WITH.areas.map((area) => (area.id === 'billing' ? { ...area, id: 'bills' } : area)) };
    expect((await answer(root, 'areas', renamed)).code).toBe(0);
    const { refresh } = stateOf(root);
    expect(Object.keys(refresh ?? {})).not.toContain('billing');
    expect(JSON.stringify(refresh)).not.toContain('links:billing');
    expect((await status(root)).areas.scans).toEqual([]);
  });
});
