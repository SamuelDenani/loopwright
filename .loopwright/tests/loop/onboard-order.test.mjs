/** The phases go survey, interview, map, check, personas: a command that cannot run is found before a persona names it. */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lines, onboard, stateOf, status } from './onboard-support.mjs';
import { PASSING, check, nameOf, personaOf, send, sendAll, withTests } from './personas-support.mjs';

describe('the order of the phases', () => {
  it('asks for the check right after the map, and for the personas after the check', async () => {
    const root = await withTests(PASSING);
    expect((await status(root)).next).toEqual({ phase: 'check', action: 'check' });
    expect((await check(root)).code).toBe(0);
    expect((await status(root)).next).toEqual({ phase: 'personas', action: 'personas' });
    await sendAll(root);
    expect((await onboard(root, ['status'])).code).toBe(0);
  });

  it('lists the phases in that order', async () => {
    const root = await withTests(PASSING);
    const names = lines((await onboard(root, ['status'])).out).slice(0, 5).map((line) => line.split(/\s+/)[0]);
    expect(names).toEqual(['survey', 'interview', 'map', 'check', 'personas']);
  });

  it('reads an onboarding.yml that was written with the old order', async () => {
    const root = await withTests(PASSING);
    await check(root);
    await sendAll(root);
    const file = join(root, '.loopwright/onboarding.yml');
    const { survey, interview, map, check: checked, personas } = stateOf(root).phases;
    const old = `phases:\n  survey: ${survey}\n  interview: ${interview}\n  map: ${map}\n  personas: ${personas}\n  check: ${checked}\n`;
    writeFileSync(file, readFileSync(file, 'utf8').replace(/phases:\n(?: {2}\w+: .*\n)+/, old));
    expect((await onboard(root, ['status'])).code).toBe(0);
  });

  it('asks for the check when the personas were written first, as the old order allowed', async () => {
    const root = await withTests(PASSING);
    await sendAll(root);
    expect((await status(root)).next).toEqual({ phase: 'check', action: 'check' });
  });
});

describe('a persona that holds another command than the map', () => {
  it('is named in the notes of status, by the builder of the area', async () => {
    const root = await withTests({ checkout: { run: 'go test ./internal/checkout/...' }, catalog: { run: 'true' } });
    await check(root);
    await sendAll(root);
    expect((await status(root)).notes).toEqual([]);
    const other = `You are ${nameOf(root, 'checkout', 'builder')}, the builder.\nYou prove a change with: go test ./...\n<!-- direct session -->\nPair.`;
    expect((await send(root, { area: 'checkout', role: 'builder', body: other })).code).toBe(0);
    expect((await status(root)).notes).toEqual([expect.stringContaining('The builder of checkout')]);
    expect((await send(root, personaOf(root, 'checkout', 'builder'))).code).toBe(0);
    expect((await status(root)).notes.filter((note) => note.includes('checkout'))).toEqual([]);
  });

  it('is not named for a command that the persona wrapped over two lines, or spaced another way', async () => {
    const root = await withTests({ checkout: { run: 'go test  -count=1 ./internal/checkout/...' }, catalog: { run: 'true' } });
    await check(root);
    await sendAll(root);
    const body = `You are ${nameOf(root, 'checkout', 'builder')}, the builder.\nYou prove a change with: go test\n-count=1\n  ./internal/checkout/...\n<!-- direct session -->\nPair.`;
    expect((await send(root, { area: 'checkout', role: 'builder', body })).code).toBe(0);
    expect((await status(root)).notes).toEqual([]);
  });
});
