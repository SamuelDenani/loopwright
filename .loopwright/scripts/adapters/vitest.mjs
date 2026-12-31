/**
 * Vitest adapter for the `tests` collector.
 *
 * Runs the configured vitest command (which writes test-results.json itself,
 * via --outputFile.json / vitest.config.mjs), then reads that file back and
 * summarises it into test-summary.json.
 */
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { runShell, writeReport } from '../lib/shell.mjs';

const TOOL_MISSING = /not found|command not found|ERR_MODULE_NOT_FOUND|npm error/i;

function readJsonIfPresent(target) {
  if (!existsSync(target)) return null;
  try {
    return JSON.parse(readFileSync(target, 'utf8'));
  } catch {
    return null;
  }
}

function toPosix(path) {
  return path.split('\\').join('/');
}

/**
 * vitest reports `testResults[].name` as an absolute path. When `root` is
 * given (ctx.hostRoot, threaded through from `collect`), relativize it so
 * `failures[].file` is repo-relative like the eslint/tsc adapters' evidence
 * — otherwise the gate's PR-comment evidence mixes absolute and relative
 * paths depending on which collector produced it. Left as-is when `root` is
 * omitted (e.g. direct unit tests of the pure summarizer) or the name isn't
 * absolute to begin with.
 */
function relativizeName(name, root) {
  if (!name) return 'unknown';
  if (!root || !isAbsolute(name)) return name;
  return toPosix(relative(root, name));
}

export function extractFailures(raw, root) {
  const failures = [];
  for (const file of raw?.testResults ?? []) {
    const name = relativizeName(file.name, root);
    for (const assertion of file.assertionResults ?? []) {
      if (assertion.status !== 'failed') continue;
      const messages = assertion.failureMessages ?? [];
      failures.push({
        file: name,
        title: assertion.fullName || assertion.title || '<untitled>',
        message: messages.join('\n').split('\n').slice(0, 6).join('\n'),
      });
    }
  }
  return failures;
}

/** The first line that says something: jest opens with a heading of its own. */
function firstReason(message = '') {
  const lines = message.split('\n').map((line) => line.trim());
  return lines.find((line) => line && !line.includes('● Test suite failed to run')) ?? 'failed, and the runner gave no reason';
}

/**
 * Files that failed with no failing test inside: an import that does not
 * resolve, a syntax error, a hook that threw. The reason is on the file, so
 * `extractFailures` cannot see them.
 */
export function extractFileFailures(raw, root) {
  return (raw?.testResults ?? [])
    .filter((file) => file.status === 'failed')
    .filter((file) => !(file.assertionResults ?? []).some((assertion) => assertion.status === 'failed'))
    .map((file) => ({ file: relativizeName(file.name, root), message: firstReason(file.message) }));
}

/**
 * Summarises a parsed vitest JSON reporter payload (`raw`, or `null` when no
 * JSON was produced) plus the process exit outcome (`ok`) into the
 * test-summary.json shape. `root` is optional and, when given, relativizes
 * `failures[].file` and `fileFailures[].file` against it (see relativizeName above).
 */
export function summarizeTestResults(raw, ok, root) {
  const failures = extractFailures(raw, root);
  const fileFailures = extractFileFailures(raw, root);
  const count = (key, fallback = 0) => raw?.[key] ?? fallback;
  return {
    ok,
    ranSuccessfully: raw !== null && raw !== undefined,
    total: count('numTotalTests'),
    passed: count('numPassedTests'),
    failed: count('numFailedTests', failures.length),
    skipped: count('numPendingTests') + count('numTodoTests'),
    suitesFailed: count('numFailedTestSuites', fileFailures.length),
    failures: failures.slice(0, 50),
    fileFailures: fileFailures.slice(0, 50),
  };
}

export default {
  name: 'vitest',
  collector: 'tests',
  defaultCommand:
    'vitest run --coverage --coverage.reporter=json-summary --coverage.reportsDirectory=.loopwright/reports/coverage --reporter=default --reporter=json --outputFile.json=.loopwright/reports/test-results.json',
  collect(ctx) {
    const { command, cwd, reportsDir, hostRoot } = ctx;
    const result = runShell(command, cwd);
    const raw = readJsonIfPresent(resolve(reportsDir, 'test-results.json'));

    if (result.status !== 0 && raw === null && TOOL_MISSING.test(result.stderr)) {
      const error = result.stderr.trim().split('\n')[0] || 'vitest failed to run';
      writeReport(reportsDir, 'test-summary.json', { ok: false, error });
      console.log(`tests: ${error}`);
      return;
    }

    const summary = summarizeTestResults(raw, result.status === 0, hostRoot);
    writeReport(reportsDir, 'test-summary.json', summary);
    console.log(`tests: exit ${result.status}, ${summary.failures.length} failing assertion(s), ${summary.fileFailures.length} broken file(s)`);
  },
};
