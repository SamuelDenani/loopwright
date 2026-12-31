/**
 * The fixtures under fixtures/bun/<version>/ are what that Bun wrote for a
 * small project (only absolute paths and the hostname were replaced). The two
 * versions differ: 1.3 leaves `<failure>` empty and a file that does not load
 * out of the JUnit report, so both have to be read from stderr.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import bun, { summarizeBunRun, lcovToCoverageSummary } from '../scripts/adapters/bun.mjs';

const FIXTURES = join(import.meta.dirname, 'fixtures/bun');
const read = (version, name) => {
  const path = join(FIXTURES, version, name);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
};
const summarize = (version, run, over = {}) =>
  summarizeBunRun({
    junit: read(version, `${run}.junit.xml`),
    stderr: read(version, `${run}.stderr.txt`),
    status: run === 'green' ? 0 : 1,
    root: '/repo',
    cwd: '/repo',
    ...over,
  });

describe.each(['1.3.14', '1.5.0'])('bun %s output', (version) => {
  // gha: the same run as Bun prints it inside GitHub Actions.
  describe.each(['failing', 'gha'])('a %s run', (run) => {
    const summary = () => summarize(version, run);

    it('counts tests, and every file that failed as a suite', () => {
      expect(summary()).toMatchObject({ ok: false, ranSuccessfully: true, total: 7, passed: 1, failed: 4, skipped: 2, suitesFailed: 3 });
    });

    it('names each broken test with its file and reason', () => {
      const failures = summary().failures.map(({ file, title, message }) => [file, title, message.split('\n')[0]]);
      expect(failures).toEqual([
        ['math.test.ts', 'math <group> & "q" > inner > breaks', expect.stringContaining('expect(received).toBe(expected)')],
        ['math.test.ts', 'math <group> & "q" > inner > throws', expect.stringContaining('boom')],
        ['math.test.ts', 'math <group> & "q" > inner > slow', expect.stringContaining('timed out')],
        ['math.test.ts', 'hook > (unnamed)', expect.stringContaining('hook failed')],
      ]);
    });

    it('names each file that did not load', () => {
      const byFile = Object.fromEntries(summary().fileFailures.map((entry) => [entry.file, entry.message]));
      expect(byFile).toEqual({
        'missing.test.ts': expect.stringContaining("Cannot find module './nope'"),
        'syntax.test.ts': expect.stringContaining('Expected identifier but found'),
      });
    });
  });

  it('reports a run where the only file does not load', () => {
    expect(summarize(version, 'broken')).toMatchObject({ ranSuccessfully: true, total: 0, failed: 0, suitesFailed: 1 });
  });

  it('reports a green run', () => {
    expect(summarize(version, 'green')).toMatchObject({ ok: true, ranSuccessfully: true, total: 2, passed: 2, failed: 0, suitesFailed: 0 });
  });

  it('never reads a non-zero exit with nothing broken as a pass', () => {
    const summary = summarize(version, 'green', { status: 1 });
    expect(summary).toMatchObject({ suitesFailed: 1, fileFailures: [{ file: 'bun test' }] });
    expect(summary.fileFailures[0].message).toMatch(/coverageThreshold/);
  });

  // `flaky` passes on its second attempt, `always` fails all three, and two
  // cases of a `test.each` share the name `same`, the first one failing.
  it('counts a retried test once, by how it ended', () => {
    const summary = summarize(version, 'retry');
    expect(summary).toMatchObject({ total: 4, passed: 2, failed: 2 });
    expect(summary.failures.map(({ title, message }) => [title, message.split('\n')[0]])).toEqual([
      ['always', expect.stringContaining('always')],
      ['same', expect.stringContaining('expect(received).toBe(expected)')],
    ]);
  });

  it('names files from the repo root when the tests run in a folder of it', () => {
    const summary = summarize(version, 'failing', { cwd: '/repo/pkg' });
    expect(summary.failures[0].file).toBe('pkg/math.test.ts');
    expect(summary.fileFailures.map((entry) => entry.file).sort()).toEqual(['pkg/missing.test.ts', 'pkg/syntax.test.ts']);
  });

  it('measures lines and functions, and leaves branches and statements out', () => {
    const { total, ...files } = lcovToCoverageSummary(read(version, 'green.lcov.info'), '/repo');
    expect(Object.keys(total).sort()).toEqual(['functions', 'lines']);
    expect(total.functions).toEqual({ total: 3, covered: 2, pct: (2 / 3) * 100 });
    expect(total.lines.total).toBe(7);
    expect(total.lines.covered).toBeLessThan(7);
    expect(Object.keys(files)).toEqual([resolve('/repo', 'src/math.ts')]);
  });
});

describe('a bun run that did not happen', () => {
  it.each([
    ['a preload is missing', 'error: preload not found "./missing.ts"\n', 1, 'preload not found "./missing.ts"'],
    ['no test file matches', 'error: 0 test files matching **{.test}.{ts} in --cwd="/repo"\n', 1, '0 test files matching'],
    ['bun is not installed', 'sh: bun: command not found\n', 127, 'bun: command not found'],
    ['a test called process.exit(0)', '', 0, 'no JUnit report'],
  ])('is a collector failure when %s', (_, stderr, status, error) => {
    const summary = summarizeBunRun({ junit: null, stderr, status, root: '/repo', cwd: '/repo' });
    expect(summary).toEqual({ ok: false, error: expect.stringContaining(error) });
  });
});

describe('lcov without totals', () => {
  it('reports nothing measured as nothing, never as 0 or 100', () => {
    expect(lcovToCoverageSummary('SF:a.ts\nFNF:0\nFNH:0\nLF:0\nLH:0\nend_of_record\n', '/repo').total).toEqual({});
  });
});

describe('bun adapter collect()', () => {
  let dir;
  const file = (name) => join(dir, name);
  const fixture = (name) => `'${join(FIXTURES, '1.3.14', name)}'`;
  const collect = (command) => {
    bun.collect({ command, cwd: dir, reportsDir: dir, hostRoot: dir });
    return JSON.parse(readFileSync(file('test-summary.json'), 'utf8'));
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'lw-bun-'));
  });

  it('writes the test summary and the coverage summary', () => {
    const summary = collect(`cp ${fixture('green.junit.xml')} junit.xml && mkdir -p coverage && cp ${fixture('green.lcov.info')} coverage/lcov.info`);
    expect(summary).toMatchObject({ ok: true, total: 2 });
    const coverage = JSON.parse(readFileSync(file('coverage/coverage-summary.json'), 'utf8'));
    expect(coverage.total.lines).toMatchObject({ total: 7, covered: 6 });
  });

  it('leaves no coverage summary when Bun measured no line', () => {
    collect(`cp ${fixture('green.junit.xml')} junit.xml && mkdir -p coverage && touch coverage/lcov.info`);
    expect(existsSync(file('coverage/coverage-summary.json'))).toBe(false);
  });

  it('asks Bun for plain output, so that its failure marks can be read', () => {
    collect('echo "error: FORCE_COLOR=$FORCE_COLOR" >&2; exit 1');
    expect(JSON.parse(readFileSync(file('test-summary.json'), 'utf8')).error).toBe('FORCE_COLOR=0');
  });

  it('never reads what an earlier run left behind', () => {
    mkdirSync(file('coverage'));
    writeFileSync(file('junit.xml'), read('1.3.14', 'green.junit.xml'));
    writeFileSync(file('coverage/lcov.info'), read('1.3.14', 'green.lcov.info'));
    writeFileSync(file('coverage/coverage-summary.json'), '{}');
    expect(collect('true')).toMatchObject({ ok: false });
    expect(existsSync(file('coverage/coverage-summary.json'))).toBe(false);
  });
});
