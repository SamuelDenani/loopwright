/**
 * A failing test has to be the reason the gate gives. End to end: a runner's
 * own JSON goes through the adapter and the gate, in a scratch host.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ENGINE = resolve(import.meta.dirname, '..');
const UNCONFIGURED = { adapter: 'unconfigured' };

let host;

function gate(...args) {
  return spawnSync(process.execPath, [join(host, '.loopwright/scripts/quality-gate.mjs'), ...args], { cwd: host, encoding: 'utf8' });
}

/** Scores a run of `adapter` that produced `raw`, and coverage when `lines` is given. */
function score({ adapter = 'vitest', raw, command, lines, dropPolicies = [] }) {
  const config = JSON.parse(readFileSync(join(ENGINE, 'config.default.json'), 'utf8'));
  for (const id of dropPolicies) delete config.metrics[id];
  config.sources = { roots: ['src'], extensions: ['.mjs'] };
  config.collectors = {
    typecheck: UNCONFIGURED, lint: UNCONFIGURED, audit: UNCONFIGURED, duplication: UNCONFIGURED,
    tests: { adapter, command: command ?? `exit ${raw.success ? 0 : 1}` },
  };
  writeFileSync(join(host, '.loopwright/config.json'), JSON.stringify(config));

  const reports = join(host, '.loopwright/reports');
  mkdirSync(join(reports, 'coverage'), { recursive: true });
  if (raw) writeFileSync(join(reports, 'test-results.json'), JSON.stringify(raw));
  if (lines !== undefined) {
    const total = Object.fromEntries(['lines', 'branches', 'functions', 'statements'].map((key) => [key, { pct: lines }]));
    writeFileSync(join(reports, 'coverage/coverage-summary.json'), JSON.stringify({ total }));
  }

  spawnSync(process.execPath, [join(host, '.loopwright/scripts/run-report.mjs'), '--all'], { cwd: host });
  const { status, stdout } = gate();
  const read = (name) => readFileSync(join(reports, name), 'utf8');
  return { status, stdout, markdown: read('quality-gate.md'), report: JSON.parse(read('quality-gate.json')) };
}

const blocked = (report) => report.metrics.filter((entry) => entry.status === 'block').map((entry) => entry.id);

const oneFailure = () => ({
  success: false, numTotalTests: 2, numPassedTests: 1, numFailedTests: 1, numFailedTestSuites: 1,
  testResults: [{
    name: join(host, 'src/sum.test.mjs'), status: 'failed', message: '',
    assertionResults: [
      { status: 'passed', fullName: 'adds zero', title: 'adds zero' },
      { status: 'failed', fullName: 'sum adds two numbers', title: 'adds two numbers', failureMessages: ['AssertionError: expected 3 to be 4\n    at src/sum.test.mjs:3:1'] },
    ],
  }],
});

// What each runner writes for a file that imports a module that is not there.
const LOAD_ERROR = {
  vitest: "Cannot find module './nope.mjs' imported from src/load.test.mjs",
  jest: "  ● Test suite failed to run\n\n    Cannot find module './nope.mjs' from 'src/load.test.mjs'\n\n      at Resolver._throwModNotFoundError (index.js:1031:11)\n",
};
const brokenFile = (message, assertionResults = []) => ({
  success: false, numTotalTests: assertionResults.length, numPassedTests: 0, numFailedTests: 0, numFailedTestSuites: 1,
  testResults: [{ name: join(host, 'src/load.test.mjs'), status: 'failed', message, assertionResults }],
});

beforeEach(() => {
  host = mkdtempSync(join(tmpdir(), 'lw-failing-'));
  mkdirSync(join(host, 'src'));
  mkdirSync(join(host, '.loopwright'));
  writeFileSync(join(host, 'src/sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  cpSync(join(ENGINE, 'scripts'), join(host, '.loopwright/scripts'), { recursive: true });
  symlinkSync(join(ENGINE, 'node_modules'), join(host, '.loopwright/node_modules'));
});

describe.each(['vitest', 'jest'])('a failing test under %s', (adapter) => {
  it.each([
    ['no coverage, as Vitest leaves it', undefined],
    ['the partial coverage of a run that stopped early', 50],
  ])('blocks for the test and not for coverage, with %s', (_, lines) => {
    const { status, stdout, markdown, report } = score({ adapter, raw: oneFailure(), lines });
    expect(status).toBe(1);
    expect(blocked(report)).toEqual(['tests.failed', 'tests.suitesFailed']);
    expect(report.metrics[0].reason).toBe('1 exceeds the hard limit of 0');
    expect(stdout).not.toMatch(/collector failed/);
    expect(markdown).not.toMatch(/uncovered lines/);
  });

  it('is named in the terminal, with its file and its first message line', () => {
    const { stdout } = score({ adapter, raw: oneFailure() });
    expect(stdout).toContain('src/sum.test.mjs — sum adds two numbers — AssertionError: expected 3 to be 4');
  });

  it('names a test file that does not load, with its error, in the terminal and in the comment', () => {
    const { status, stdout, markdown, report } = score({ adapter, raw: brokenFile(LOAD_ERROR[adapter]) });
    expect(status).toBe(1);
    expect(blocked(report)).toEqual(['tests.suitesFailed']);
    for (const output of [stdout, markdown]) {
      expect(output).toMatch(/src\/load\.test\.mjs`? — Cannot find module '\.\/nope\.mjs'/);
    }
  });
});

describe('a failing run', () => {
  it('names the file when a hook fails and the runner gives no message', () => {
    const { stdout } = score({ raw: brokenFile('', [{ status: 'skipped', title: 'b', fullName: 'grp b' }]) });
    expect(stdout).toMatch(/src\/load\.test\.mjs — .*no reason/);
  });

  it.each([
    ['a test', () => oneFailure()],
    ['a file that does not load', () => brokenFile(LOAD_ERROR.vitest)],
  ])('never passes on %s when the config has no policy for tests', (_, raw) => {
    const { status, stdout } = score({ raw: raw(), lines: 100, dropPolicies: ['tests.failed', 'tests.suitesFailed'] });
    expect(status).toBe(1);
    expect(stdout).toMatch(/\[BLOCK\].*failing test never passes/);
  });

  it('cannot become the baseline', () => {
    score({ raw: oneFailure() });
    const { status, stderr } = gate('--update-baseline');
    expect(status).toBe(2);
    expect(stderr).toMatch(/1 test\(s\).*failed/);
    expect(existsSync(join(host, '.loopwright/baseline.json'))).toBe(false);
  });
});

describe('a passing run', () => {
  const passing = { success: true, numTotalTests: 1, numPassedTests: 1, numFailedTests: 0, numFailedTestSuites: 0, testResults: [] };

  it('still blocks as a collector failure when it leaves no coverage', () => {
    const { status, report } = score({ raw: passing });
    expect(status).toBe(1);
    expect(blocked(report)).toContain('coverage.lines');
    expect(report.failed).toEqual([{ collector: 'tests', error: 'coverage/coverage-summary.json missing — collector did not run' }]);
  });

  it('still blocks on the coverage floor', () => {
    const { status, report } = score({ raw: passing, lines: 50 });
    expect(status).toBe(1);
    expect(blocked(report)).toContain('coverage.lines');
  });
});

describe('under bun', () => {
  /** A command that leaves what that recorded run of Bun left. */
  function replay(run, status) {
    const from = (name) => `'${join(ENGINE, 'tests/fixtures/bun/1.3.14', `${run}.${name}`)}'`;
    const coverage = run === 'green' ? `mkdir -p .loopwright/reports/coverage; cp ${from('lcov.info')} .loopwright/reports/coverage/lcov.info; ` : '';
    return `cp ${from('junit.xml')} .loopwright/reports/junit.xml; ${coverage}cat ${from('stderr.txt')} >&2; exit ${status}`;
  }

  it('names the broken test and the file that does not load', () => {
    const { status, stdout, report } = score({ adapter: 'bun', command: replay('failing', 1) });
    expect(status).toBe(1);
    expect(blocked(report)).toEqual(['tests.failed', 'tests.suitesFailed']);
    expect(stdout).toContain('math.test.ts — math <group> & "q" > inner > breaks — error: expect(received).toBe(expected)');
    expect(stdout).toContain("missing.test.ts — Cannot find module './nope'");
  });

  it('shows branches and statements as not measured, and blocks on the line floor', () => {
    const { report } = score({ adapter: 'bun', command: replay('green', 0) });
    const metric = (id) => report.metrics.find((entry) => entry.id === id);
    for (const id of ['coverage.branches', 'coverage.statements']) {
      expect(metric(id)).toMatchObject({ current: null, status: 'warn', reason: 'no data collected for this metric' });
    }
    expect(metric('coverage.lines')).toMatchObject({ current: 85.71, status: 'new' });
    expect(metric('coverage.functions')).toMatchObject({ current: 66.67, status: 'block' });
  });
});
