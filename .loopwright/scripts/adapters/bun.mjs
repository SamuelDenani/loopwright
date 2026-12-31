/**
 * `bun test` adapter for the `tests` collector.
 *
 * The configured command writes a JUnit report and an lcov file; this reads
 * both into test-summary.json and coverage/coverage-summary.json. The reports
 * alone are not enough: Bun 1.3 leaves `<failure>` empty and a file that does
 * not load out of the JUnit report, so its stderr is read too.
 *
 * Bun measures lines and functions only. Branches and statements stay out of
 * the summary, so the gate shows them as not measured.
 */
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { runShell, writeReport } from '../lib/shell.mjs';

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

function decode(text) {
  return text.replace(/&(#x?)?(\w+);/g, (whole, numeric, body) => {
    if (numeric) return String.fromCodePoint(Number.parseInt(body, numeric === '#x' ? 16 : 10));
    return ENTITIES[body] ?? whole;
  });
}

function attributes(text) {
  return Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, decode(value)]));
}

const CASE_MARKS = {
  failure: (testCase, attrs) => (testCase.failure = attrs),
  skipped: (testCase) => (testCase.skipped = true),
};

/** Every testcase, with the names of the `describe` blocks around it. */
function testCases(junit) {
  const suites = [];
  const cases = [];
  for (const [, closing, tag, rest] of junit.matchAll(/<(\/?)(testsuite|testcase|failure|skipped)\b([^>]*)>/g)) {
    const attrs = attributes(rest);
    if (closing) {
      if (tag === 'testsuite') suites.pop();
    } else if (tag === 'testsuite') {
      // The suite named after its file is not a `describe` block.
      suites.push(attrs.name === attrs.file ? null : attrs.name);
    } else if (tag === 'testcase') {
      cases.push({ file: attrs.file, line: attrs.line, name: attrs.name, title: [...suites.filter(Boolean), attrs.name].join(' > ') });
    } else {
      CASE_MARKS[tag](cases.at(-1), attrs);
    }
  }
  return cases;
}

// Only a name Bun would run: a test may print `src/math.ts:` itself.
const FILE_HEADER = /^(?:::group::)?(\S.*[._](?:test|spec)\.[cm]?[jt]sx?):$/;
const ERROR_LINE = /^(?:error|\w*Error): .+/;
const FAILED_TEST = /^\(fail\) (.+?)(?: \(attempt \d+\))?(?: \[[\d.]+m?s\])?$/;

/** An error belongs to the file when it did not load, else to the next `(fail)`. */
function readError(state, line) {
  state.error = line;
  if (state.unhandled && !state.unloaded.has(state.file)) state.unloaded.set(state.file, line);
}

/** Each shape of line that matters, and what it says about the run so far. */
const STDERR_LINES = [
  [FILE_HEADER, (state, file) => Object.assign(state, { file, error: null, unhandled: false })],
  [/^# Unhandled error between tests$/, (state) => (state.unhandled = true)],
  [ERROR_LINE, readError],
  [FAILED_TEST, (state, title) => {
    state.last = `${state.file}\n${title}`;
    state.reasons.set(state.last, state.error);
    state.error = null;
  }],
  [/^ {2}\^ (this test .+)/, (state, reason) => state.reasons.set(state.last, reason)],
  [/^\(pass\) /, (state) => (state.error = null)],
];

/**
 * What only stderr says: why each test failed, and which files did not load.
 * A test's error is printed above its `(fail)` line, a time-out below it.
 */
function readStderr(stderr) {
  const state = { reasons: new Map(), unloaded: new Map(), file: null, error: null, unhandled: false, last: null };
  for (const line of stripVTControlCharacters(stderr).split(/\r?\n/)) {
    for (const [pattern, read] of STDERR_LINES) {
      const match = pattern.exec(line);
      if (!match) continue;
      read(state, match[1] ?? match[0]);
      break;
    }
  }
  return state;
}

function firstLines(text) {
  return text.split('\n').slice(0, 6).join('\n');
}

/** The first thing a run that never started said for itself. */
function noRunReason(stderr, status) {
  const line = stripVTControlCharacters(stderr).split('\n').find((entry) => entry.trim());
  return line?.replace(/^error: /, '').trim() ?? `bun test exited ${status} and wrote no JUnit report`;
}

/** The last `<n> <label>` line of Bun's closing count, or 0. */
function counted(stderr, label) {
  const matches = [...stripVTControlCharacters(stderr).matchAll(new RegExp(`^ *(\\d+) ${label}s?$`, 'gm'))];
  return Number(matches.at(-1)?.[1] ?? 0);
}

/**
 * Bun 1.3 writes one testcase for each attempt of a retried test. Its closing
 * count says how many tests failed in the end, so only the failures beyond it
 * can be earlier attempts: ones the same test follows.
 */
function withoutEarlierAttempts(tests, stderr) {
  if (!/^Ran \d+ tests? across/m.test(stderr)) return tests;
  let excess = tests.filter((entry) => entry.failure).length - (counted(stderr, 'fail') - counted(stderr, 'error'));
  const id = (entry) => `${entry?.file}\n${entry?.line}\n${entry?.title}`;
  return tests.filter((entry, index) => {
    const earlier = excess > 0 && entry.failure && id(tests[index + 1]) === id(entry);
    if (earlier) excess -= 1;
    return !earlier;
  });
}

/**
 * The test-summary.json of one run: the same shape the vitest summarizer
 * returns, or `{ ok: false, error }` when no test ran at all.
 */
export function summarizeBunRun({ junit, stderr, status, root, cwd }) {
  // With only files that do not load, Bun 1.3 writes no report but does finish.
  if (junit === null && !/^Ran \d+ tests? across/m.test(stderr)) {
    return { ok: false, error: noRunReason(stderr, status) };
  }
  const name = (file) => relative(root, resolve(cwd, file)).split('\\').join('/');
  const { reasons, unloaded } = readStderr(stderr);
  const cases = testCases(junit ?? '');
  // Bun 1.5 reports a file that does not load as a testcase of this name.
  const unhandled = cases.filter((entry) => entry.name === '(unhandled error)');
  for (const entry of unhandled) {
    if (!unloaded.has(entry.file)) unloaded.set(entry.file, entry.failure?.message ?? 'did not load');
  }

  const tests = withoutEarlierAttempts(cases.filter((entry) => !unhandled.includes(entry)), stderr);
  const failures = tests
    .filter((entry) => entry.failure)
    .map(({ file, title, failure }) => ({
      file: name(file),
      title,
      message: firstLines(reasons.get(`${file}\n${title}`) ?? failure.message ?? failure.type ?? 'failed'),
    }));
  const fileFailures = [...unloaded].map(([file, message]) => ({
    file: file ? name(file) : 'bun test',
    message: message.replace(/^error: /, '').split('\n')[0],
  }));
  if (status !== 0 && failures.length + fileFailures.length === 0) {
    const message = `exited ${status} with no failing test. A missed \`coverageThreshold\` in bunfig.toml can do this`;
    fileFailures.push({ file: 'bun test', message });
  }

  const skipped = tests.filter((entry) => entry.skipped).length;
  return {
    ok: status === 0,
    ranSuccessfully: true,
    total: tests.length,
    passed: tests.length - failures.length - skipped,
    failed: failures.length,
    skipped,
    suitesFailed: new Set([...failures, ...fileFailures].map((entry) => entry.file)).size,
    failures: failures.slice(0, 50),
    fileFailures: fileFailures.slice(0, 50),
  };
}

/** lcov's `LF`/`LH` and `FNF`/`FNH` pairs, in the shape of coverage-summary.json. */
export function lcovToCoverageSummary(lcov, cwd) {
  const keys = { LF: ['lines', 'total'], LH: ['lines', 'covered'], FNF: ['functions', 'total'], FNH: ['functions', 'covered'] };
  const files = {};
  const total = {};
  let current = null;
  for (const line of lcov.split(/\r?\n/)) {
    const [key, value] = line.split(/:(.*)/);
    if (key === 'SF') current = files[resolve(cwd, value)] = {};
    if (!current || !keys[key]) continue;
    const [metric, field] = keys[key];
    for (const entry of [current, total]) {
      entry[metric] ??= { total: 0, covered: 0 };
      entry[metric][field] += Number(value);
    }
  }
  for (const entry of [total, ...Object.values(files)]) {
    for (const [metric, counts] of Object.entries(entry)) {
      // Nothing to cover is not 0% or 100%: leave the metric out.
      if (counts.total === 0) delete entry[metric];
      else counts.pct = (counts.covered / counts.total) * 100;
    }
  }
  return { total, ...files };
}

const readIfPresent = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);

export default {
  name: 'bun',
  collector: 'tests',
  defaultCommand:
    'bun test --coverage --coverage-reporter=lcov --coverage-dir=.loopwright/reports/coverage --reporter=junit --reporter-outfile=.loopwright/reports/junit.xml',
  collect(ctx) {
    const { command, cwd, reportsDir, hostRoot } = ctx;
    const junitPath = resolve(reportsDir, 'junit.xml');
    const lcovPath = resolve(reportsDir, 'coverage/lcov.info');
    // Bun writes neither when a run dies early, so an old one would be read as this one's.
    for (const stale of [junitPath, lcovPath, resolve(reportsDir, 'coverage/coverage-summary.json')]) {
      rmSync(stale, { force: true });
    }

    // With colour forced on, Bun prints a symbol in place of `(fail)`.
    const { status, stderr } = runShell(command, cwd, { env: { FORCE_COLOR: '0' } });
    const summary = summarizeBunRun({ junit: readIfPresent(junitPath), stderr, status, root: hostRoot, cwd });
    writeReport(reportsDir, 'test-summary.json', summary);
    const lcov = readIfPresent(lcovPath);
    const coverage = lcov === null ? null : lcovToCoverageSummary(lcov, cwd);
    // An lcov with no line in it measured nothing: left out, the gate blocks.
    if (coverage?.total.lines) writeReport(reportsDir, 'coverage/coverage-summary.json', coverage);
    console.log(
      summary.error
        ? `tests: ${summary.error}`
        : `tests: exit ${status}, ${summary.failures.length} failing assertion(s), ${summary.fileFailures.length} broken file(s)`,
    );
  },
};
