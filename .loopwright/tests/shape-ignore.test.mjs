import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

// Only the static analysis matters here. Pointing the collectors at a path
// that does not exist keeps this file independent of a real gate run.
vi.mock('../scripts/lib/paths.mjs', () => ({ REPORTS_DIR: '/nonexistent/loopwright-reports' }));

const { collectMetrics } = await import('../scripts/lib/collect-metrics.mjs');

describe('collectMetrics — sources.shapeIgnore', () => {
  // Assembled from variables because this is bait for the analyzer: written
  // out literally, it would trip the pre-commit shortcut scanner.
  const skip = '.skip';
  const only = '.only';
  const branches = 'if (a) { if (a > 1) { if (a > 2) { x(); } } }';
  const longTest = [
    `it${skip}('skipped', () => { expect(1).toBe(1); });`,
    `it${only}('focused', () => { expect(1).toBe(1); });`,
    "it('asserts nothing', (a) => {",
    ...Array.from({ length: 25 }, () => `  ${branches}`),
    '});',
  ].join('\n');

  let root;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'lw-shape-'));
    mkdirSync(join(root, 'src', 'specs'), { recursive: true });
  });

  function metricsWith(sources, testFile = 'src/a.test.mjs') {
    writeFileSync(join(root, 'src/a.mjs'), 'export const a = (b) => (b ? 1 : 0);\n');
    writeFileSync(join(root, testFile), longTest);
    return collectMetrics(root, {
      sources: { roots: ['src'], extensions: ['.mjs'], ...sources },
      limits: { fileCodeLines: { warn: 10, block: 20 } },
    });
  }

  it('measures the shape of every scanned file when it is not configured', () => {
    const { metrics } = metricsWith({});
    expect(metrics['size.oversizedFiles']).toBe(1);
    expect(metrics['complexity.max']).toBeGreaterThan(50);
  });

  it.each([
    ['a file-suffix glob', '**/*.test.mjs', 'src/a.test.mjs'],
    ['a directory glob', '**/specs/**', 'src/specs/a.mjs'],
    ['an exact file name', '**/a.test.mjs', 'src/a.test.mjs'],
  ])('leaves a file matched by %s out of size and complexity', (_, pattern, testFile) => {
    const { metrics, analysis } = metricsWith({ shapeIgnore: [pattern] }, testFile);
    expect(metrics['size.oversizedFiles']).toBe(0);
    expect(metrics['complexity.max']).toBe(2);
    expect(analysis.files.map((entry) => entry.file)).toEqual(['src/a.mjs']);
    expect(analysis.functions.every((fn) => fn.file === 'src/a.mjs')).toBe(true);
  });

  // The point of the split (#21): leaving the shape scan must not be a way to
  // leave the anti-cheat scan.
  it('still counts skipped, focused and assertionless tests in a file it leaves out', () => {
    const { metrics, evidence } = metricsWith({ shapeIgnore: ['**/*.test.mjs'] });
    expect(metrics['size.oversizedFiles']).toBe(0);
    expect(metrics['integrity.skippedTests']).toBe(1);
    expect(metrics['integrity.focusedTests']).toBe(1);
    expect(metrics['integrity.assertionlessTests']).toBe(1);
    expect(evidence['integrity.skippedTests'][0]).toMatchObject({ file: 'src/a.test.mjs', line: 1 });
  });

  it('matches a file name whole, not as the tail of a longer one', () => {
    const { analysis } = metricsWith({ shapeIgnore: ['**/a.test.mjs'] }, 'src/extra.test.mjs');
    expect(analysis.files).toHaveLength(2);
  });

  it('matches directories inside the repo only, not the path the repo is checked out under', () => {
    const { analysis } = metricsWith({ shapeIgnore: [`**/${basename(root)}/**`] });
    expect(analysis.files).toHaveLength(2);
  });
});
