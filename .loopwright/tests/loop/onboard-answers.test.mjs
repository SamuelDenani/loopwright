import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AREAS, OTHER_ANSWERS, answer, lines, mapOf, onboard, shop, stateOf, status } from './onboard-support.mjs';

const started = async (extra) => {
  const root = shop(extra);
  await onboard(root, ['start']);
  return root;
};
const WITH_GATE = { '.loopwright/config.json': { collectors: { tests: { adapter: 'vitest' } } } };

describe('the questions', () => {
  it('come in order, and the next one is the first with no answer', async () => {
    const root = await started();
    const order = [['areas', AREAS], ...Object.entries(OTHER_ANSWERS)];
    for (const [key, value] of order) {
      expect((await status(root)).next).toMatchObject({ action: 'answer', key });
      expect((await answer(root, key, value)).code).toBe(0);
    }
    expect((await status(root)).next).toMatchObject({ phase: 'map', action: 'map' });
    expect(stateOf(root).phases.interview).toBe('2026-01-02');
  });

  it('skip the commands and the shortcuts when the gate runs and measures them', async () => {
    const root = await started(WITH_GATE);
    await answer(root, 'areas', AREAS);
    expect((await status(root)).questions.missing).toEqual(['product', 'never', 'offLimits', 'replacing', 'names']);
    for (const key of ['commands', 'shortcuts']) {
      const result = await answer(root, key, {});
      expect(result.code).toBe(1);
      expect(result.out).toMatch(new RegExp(`^REFUSED ${key}: .*gate`));
    }
  });

  it('count an empty answer as an answer, except for the areas', async () => {
    const root = await started();
    for (const [key, empty] of [['product', ''], ['never', []], ['offLimits', []], ['replacing', []], ['commands', {}], ['shortcuts', {}]]) {
      expect((await answer(root, key, empty)).code).toBe(0);
    }
    expect((await status(root)).questions.answered).toEqual(['product', 'never', 'offLimits', 'replacing', 'commands', 'shortcuts']);
    const result = await answer(root, 'areas', { areas: [] });
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^REFUSED areas: .*at least one area/);
  });
});

describe('an answer of the wrong shape', () => {
  it.each([
    ['product', 7, /product: .*text/],
    ['never', ['ok', ''], /never\[1\]/],
    ['never', 'a sentence', /never: .*list/],
    ['commands', { test: 3 }, /commands\.test/],
    ['shortcuts', { notAnAct: ['x'] }, /shortcuts\.notAnAct: .*skippedTests/],
    ['shortcuts', { skippedTests: 'x' }, /shortcuts\.skippedTests/],
  ])('is refused: %s %j', async (key, value, message) => {
    const root = await started();
    const result = await answer(root, key, value);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(message);
    expect(stateOf(root).answers).toEqual({});
  });

  it('is refused with every problem at once, and nothing is kept', async () => {
    const root = await started();
    const result = await answer(root, 'offLimits', [{ path: '/etc', why: 'x' }, { path: 'a/**' }, { path: 'b/**', why: 'ok', extra: 1 }]);
    expect(result.code).toBe(1);
    expect(lines(result.out).filter((line) => line.startsWith('REFUSED offLimits'))).toHaveLength(3);
    expect(stateOf(root).answers).toEqual({});
  });
});

describe('how an answer arrives', () => {
  it('is read from a file, from stdin with a dash, and refused when it is not JSON', async () => {
    const root = await started();
    const file = join(root, 'product.json');
    writeFileSync(file, '"From a file."');
    expect((await onboard(root, ['answer', 'product', '--input', file])).code).toBe(0);
    expect(stateOf(root).answers.product).toBe('From a file.');
    const broken = await onboard(root, ['answer', 'product', '--input', '-']);
    expect(broken.code).toBe(1);
    expect(broken.out).toMatch(/^REFUSED product: .*JSON/);
  });

  it.each([
    [['answer'], /key/],
    [['answer', 'nope', '--input', '-'], /areas, product/],
    [['answer', 'product'], /--input/],
    [['answer', 'product', '--input', '/nonexistent/file'], /\/nonexistent\/file/],
  ])('could not run for %j', async (args, message) => {
    const result = await onboard(await started(), args, '');
    expect(result.code).toBe(2);
    expect(result.out).toMatch(message);
  });

  it('is refused before start', async () => {
    const result = await answer(shop(), 'product', 'x');
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/loop onboard start/);
  });
});

describe('the names', () => {
  it('need the areas first, and only the ones that exist', async () => {
    const root = await started();
    expect((await answer(root, 'names', {})).out).toMatch(/^REFUSED names: .*areas/);
    await answer(root, 'areas', AREAS);
    const result = await answer(root, 'names', { coordinator: 3, areas: { ghost: { builder: 'a', reviewer: 'b' }, checkout: { builder: 4, reviwer: 'x' } } });
    expect(result.code).toBe(1);
    expect(lines(result.out)).toHaveLength(4);
    expect((await answer(root, 'names', { areas: { rest: { builder: '', reviewer: '' } } })).code).toBe(0);
  });

  it('end up beside each area in the map', async () => {
    const root = await started();
    await answer(root, 'areas', AREAS);
    await answer(root, 'names', OTHER_ANSWERS.names);
    const map = mapOf(root);
    expect(map.coordinator).toBe('Nora');
    expect(map.areas[0].names).toEqual({ builder: 'Vera', reviewer: 'Otto' });
  });
});
