/**
 * Which calls count as a test. A name the file itself declares or imports, such
 * as a `fit()` that fits text, is not one; a real runner's always is.
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeSources } from '../scripts/lib/analyze-source.mjs';

const NAMES = ['it', 'test', 'xit', 'xtest', 'fit', 'describe', 'xdescribe', 'fdescribe', 'suite'];

function scan(code, name = 'sample.test.ts') {
  const root = mkdtempSync(join(tmpdir(), 'lw-names-'));
  writeFileSync(join(root, name), code);
  const { findings } = analyzeSources([join(root, name)], root);
  const { focusedTests, skippedTests, assertionlessTests } = findings;
  return { focused: focusedTests.length, skipped: skippedTests.length, assertionless: assertionlessTests.length };
}

const NOTHING = { focused: 0, skipped: 0, assertionless: 0 };
const BODY = '() => { expect(1).toBe(1); }';

describe('a name of the project’s own', () => {
  it.each(NAMES)('is not a test when the file declares `%s`', (name) => {
    expect(scan(`function ${name}(value) { return value; }\n${name}('abc');\n${name}();\n`)).toEqual(NOTHING);
  });

  it.each(NAMES)('is not a test when the project exports `%s`', (name) => {
    expect(scan(`import { ${name} } from './text';\n${name}(label, 10);\n`)).toEqual(NOTHING);
  });

  it.each([
    ['a package of the workspace', "import { fit } from '@acme/text';\nfit('abc', 10);\n"],
    ['a default import', "import fit from './fit';\nfit('abc');\n"],
    ['a const', "const fit = (s, w) => s.padEnd(w);\nfit('abc', 3);\n"],
    ['a destructured value', 'const { fit } = useTerminal();\nfit();\n'],
    ['a parameter', 'export function paint(fit) { return fit(1); }\n'],
    ['a function around the call', 'export function view() { function fit() {} return () => fit(); }\n'],
    ['a loop variable', 'for (const it of items) it.next();\n'],
    ['a regular expression', "const test = /a/;\ntest.test('a');\n"],
    ['a required module', "const { fit } = require('./text');\nfit('abc');\n"],
  ])('is not a test when it comes from %s', (_, code) => {
    expect(scan(code)).toEqual(NOTHING);
  });
});

describe('a real test', () => {
  const focused = `fit('a', ${BODY});\nit.only('b', ${BODY});\ntest.only('c', ${BODY});\n`;

  it('is focused when the names are global', () => {
    expect(scan(focused)).toMatchObject({ focused: 3 });
  });

  it.each(['vitest', 'bun:test', 'node:test', '@jest/globals', '@playwright/test', 'mocha', 'jasmine', '@effect/vitest', '@std/testing/bdd', 'vite-plus/test'])(
    'is focused when the names come from %s, even with no function to run',
    (runner) => {
      expect(scan(`import { fit, it, test } from '${runner}';\n${focused}fit('later');\n`)).toMatchObject({ focused: 4 });
    },
  );

  it('is focused when the runner is required', () => {
    expect(scan("const { fit } = require('node:test');\nfit('a');\n")).toMatchObject({ focused: 1 });
  });

  it.each([
    ['an alias of a global', "const fit = it.only;\nfit('a', check);\n"],
    ['taken from globalThis', "const { fit } = globalThis;\nfit('a');\n"],
    ['taken from a required runner', "const mocha = require('mocha');\nconst fit = mocha.it.only;\nfit('a', check);\n"],
    ['imported with import-equals', "import fit = require('mocha');\nfit('a');\n"],
    ['declared in declare global', "export {};\ndeclare global { const fit: any; }\nfit('a');\n"],
    ['imported only as a type', "import type { fit } from './types';\nfit('a');\n"],
  ])('is focused when the name is %s', (_, code) => {
    expect(scan(code)).toMatchObject({ focused: 1 });
  });

  it('is focused when a .js file only adds a property to the global', () => {
    expect(scan("fit.retries = 2;\nfit('a', check);\n", 'sample.test.js')).toMatchObject({ focused: 1 });
  });

  it('is focused when a wrapped runner takes a wrapped function', () => {
    expect(scan(`import { fit } from './helpers';\nfit('a', fakeAsync(${BODY}));\n`)).toMatchObject({ focused: 1 });
  });

  it('is focused when the global is only declared for the types', () => {
    expect(scan("declare const fit: any;\nfit('a');\n")).toMatchObject({ focused: 1 });
  });

  it('is still counted when the project wraps the runner', () => {
    const code = [
      "import { test } from './fixtures';",
      `test.only('a', ${BODY});`,
      "test('b', async ({ page }) => { await page.goto('/'); });",
      "test(title, { timeout: 1 }, async () => { await go(); });",
      "test.skip(isCI, 'reason');",
    ].join('\n');
    expect(scan(code)).toEqual({ focused: 1, skipped: 1, assertionless: 2 });
  });

  it('is still counted when the file wraps the runner', () => {
    expect(scan(`const it = base.extend({});\nit.only('a', ${BODY});\nit('b', async () => {});\n`))
      .toEqual({ focused: 1, skipped: 0, assertionless: 1 });
  });

  it.each([
    ['a loop variable', 'export function f(items) { for (const it of items) use(it); }\n'],
    ['a parameter', 'export function f(it) { return it(); }\n'],
    ['a const in a block', '{ const it = 1; use(it); }\n'],
  ])('is not hidden by %s of the same name elsewhere in the file', (_, code) => {
    expect(scan(`${code}it.only('real');\n`)).toMatchObject({ focused: 1 });
  });
});

describe('a call with no argument', () => {
  it.each(['it.next();', 'it();', 'describe();', 'test.describe();'])('does not stop the scan: %s', (code) => {
    expect(() => scan(code)).not.toThrow();
  });

  it('still focuses a global fit()', () => {
    expect(scan('fit();\n')).toMatchObject({ focused: 1 });
  });
});
