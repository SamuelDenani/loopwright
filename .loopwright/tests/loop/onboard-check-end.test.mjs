import { describe, it, expect } from 'vitest';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answer, onboard, report, reportOf } from './onboard-support.mjs';
import { PASSING, check, failing, personaPath, sendAll, withTests } from './personas-support.mjs';

describe('loop onboard check, a reason that is kept', () => {
  it('is printed on every check that uses it', async () => {
    const root = await withTests(failing());
    await check(root, { red: { catalog: 'not mocked yet' } });
    const second = await check(root);
    expect(second.code).toBe(0);
    expect(second.out).toMatch(/catalog: red, still failing; the reason kept from an earlier check: not mocked yet/);
  });

  it('is not carried to another command: when the test changed, the person has to say why again', async () => {
    const root = await withTests(failing());
    await check(root, { red: { catalog: 'not mocked yet' } });
    const map = join(root, '.loopwright/map.yml');
    writeFileSync(map, readFileSync(map, 'utf8').replace('exit 3', 'exit 4'));
    const result = await check(root);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/catalog: run .*exit 4.* exited with code 4/);
  });
});

describe('what map and check say about the end', () => {
  const NOT_COMPLETE = /Onboarding is complete/;

  async function finished() {
    const root = await withTests(PASSING);
    await sendAll(root);
    await check(root);
    expect((await onboard(root, ['status'])).code).toBe(0);
    rmSync(join(root, personaPath('catalog', 'reviewer')));
    expect((await onboard(root, ['status'])).code).toBe(1);
    return root;
  }

  it('is never "complete" when status would exit 1: a map report', async () => {
    const root = await finished();
    const result = await report(root, reportOf('catalog', { test: PASSING.catalog }));
    expect(result.out).not.toMatch(NOT_COMPLETE);
    expect(result.out).toMatch(/Next: .*personas/);
  });

  it('is never "complete" when status would exit 1: a check', async () => {
    const root = await finished();
    const result = await check(root);
    expect(result.out).not.toMatch(NOT_COMPLETE);
    expect(result.out).toMatch(/Next: .*personas/);
  });

  it('is never "complete" when status would exit 1: an answer', async () => {
    const root = await finished();
    const result = await answer(root, 'product', 'A shop.');
    expect(result.out).not.toMatch(NOT_COMPLETE);
  });
});
