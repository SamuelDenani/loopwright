import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AREAS, answer, lines, mapOf, onboard, report, reportOf, shop, stateOf, status } from './onboard-support.mjs';

async function ready(extra) {
  const root = shop(extra);
  await onboard(root, ['start']);
  await answer(root, 'areas', AREAS);
  return root;
}
const mapText = (root) => readFileSync(join(root, '.loopwright/map.yml'), 'utf8');

describe('accepting reports', () => {
  it('lists only the third area as missing after two of the three', async () => {
    const root = await ready();
    await report(root, reportOf('checkout'));
    await report(root, reportOf('catalog'));
    expect((await status(root)).areas).toEqual({ all: ['checkout', 'catalog', 'rest'], mapped: ['checkout', 'catalog'], missing: ['rest'], scans: [] });
    expect((await onboard(root, ['status'])).out).toMatch(/^map .*2 of 3 areas mapped \(missing: rest\)/m);
    expect(stateOf(root).phases.map).toBeUndefined();
    await report(root, reportOf('rest'));
    expect(stateOf(root).phases.map).toBe('2026-01-02');
  });

  it('fills in saw from the working tree, trimmed, whatever the agent sees', async () => {
    const root = await ready();
    const result = await report(root, reportOf('checkout', {
      rules: [{ rule: 'Money is integer cents.', evidence: 'src/checkout/place.ts:1' }],
      relations: [{ to: 'catalog', type: 'consumes', detail: 'Prices come from it.', evidence: 'src/checkout/totals.ts:2' }],
    }));
    expect(result.code).toBe(0);
    const [checkout] = mapOf(root).areas;
    expect(checkout.rules).toEqual([{ rule: 'Money is integer cents.', evidence: 'src/checkout/place.ts:1', saw: 'export type Cents = number;' }]);
    expect(checkout.relations[0].saw).toBe('export const zero: Cents = 0;');
  });

  it('writes the file in the order of the contract, and the report in place of the area', async () => {
    const root = await ready();
    await report(root, reportOf('catalog', { stack: ['TypeScript'], entry: ['src/catalog/list.ts'], test: { run: 'npm test', needs: '' } }));
    expect(Object.keys(mapOf(root))).toEqual(['version', 'product', 'coordinator', 'never', 'offLimits', 'replacing', 'shared', 'commands', 'shortcuts', 'areas']);
    expect(mapOf(root).shared).toEqual(['package-lock.json']);
    expect(Object.keys(mapOf(root).areas[1])).toEqual(['id', 'paths', 'does', 'stack', 'entry', 'rules', 'relations', 'test']);
    await report(root, reportOf('catalog', { does: 'Lists things.' }));
    expect(mapOf(root).areas[1].does).toBe('Lists things.');
    expect(mapOf(root).areas[1].test).toBeNull();
  });

  it('accepts a report with no rule and no relation, and prints what the repo contradicts without keeping it', async () => {
    const root = await ready();
    const result = await report(root, reportOf('rest', { contradicts: ['The config says Jest, and the tests use Vitest.'] }));
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/contradicts.*\n.*Jest, and the tests use Vitest/is);
    expect(mapText(root)).not.toMatch(/Vitest/);
  });
});

describe('refusing a report', () => {
  const rule = (evidence) => ({ rules: [{ rule: 'Some rule.', evidence }] });
  it.each([
    ['evidence on a line that does not exist', rule('src/checkout/place.ts:99'), /evidence "src\/checkout\/place\.ts:99".*line/],
    ['evidence on the line after the last', rule('src/checkout/place.ts:6'), /past the end/],
    ['evidence on a blank line', rule('src/checkout/place.ts:2'), /blank/],
    ['evidence in a file that is not tracked', rule('src/nothing.ts:1'), /not tracked/],
    ['evidence that is missing', { rules: [{ rule: 'Some rule.' }] }, /rules\[0\]: .*evidence/],
    ['evidence that is not file:line', rule('src/checkout/place.ts'), /path:line/],
    ['a relation to an area that does not exist', { relations: [{ to: 'ghost', type: 'imports', detail: 'x', evidence: 'src/checkout/place.ts:1' }] }, /unknown area "ghost"/],
    ['a relation to itself', { relations: [{ to: 'checkout', type: 'imports', detail: 'x', evidence: 'src/checkout/place.ts:1' }] }, /itself/],
    ['a relation of a type outside the five', { relations: [{ to: 'catalog', type: 'likes', detail: 'x', evidence: 'src/checkout/place.ts:1' }] }, /type "likes".*imports, published-by, consumes, exposed-by, shares-infra/],
    ['an entry that is not tracked', { entry: ['src/ghost.ts'] }, /entry .*src\/ghost\.ts.*not tracked/],
    ['a field that nobody knows', { stak: ['Go'] }, /unknown field "stak"/],
    ['a saw given by the agent', { rules: [{ rule: 'Some rule.', evidence: 'src/checkout/place.ts:1', saw: 'x' }] }, /saw/],
    ['no does', { does: '' }, /does/],
    ['an area that does not exist', { area: 'ghost' }, /unknown area "ghost"/],
  ])('refuses %s', async (_, extra, message) => {
    const root = await ready();
    const before = mapText(root);
    const result = await report(root, reportOf('checkout', extra));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(message);
    expect(mapText(root)).toBe(before);
  });

  it('lists every problem in one go, and writes nothing', async () => {
    const root = await ready();
    const before = mapText(root);
    const result = await report(root, { area: 'checkout', does: '', entry: ['x.ts'], rules: [{ rule: 'r', evidence: 'src/checkout/place.ts:2' }, { rule: 's' }] });
    expect(lines(result.out).filter((line) => line.startsWith('REFUSED '))).toHaveLength(4);
    expect(mapText(root)).toBe(before);
  });

  it('is refused before the areas are confirmed, and when it is not JSON', async () => {
    const root = shop();
    await onboard(root, ['start']);
    expect((await report(root, reportOf('checkout'))).out).toMatch(/^REFUSED map: .*areas/);
    const broken = await onboard(await ready(), ['map', '--input', '-'], undefined);
    expect(broken.out).toMatch(/^REFUSED map: .*JSON/);
  });
});
