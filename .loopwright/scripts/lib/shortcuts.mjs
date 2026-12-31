/**
 * The seven ways to buy a green build, and how JavaScript and TypeScript
 * spell them. One entry per integrity metric, under the name that
 * analyze-source.mjs gives its findings.
 *
 * `measured` holds what the patterns in analyze-source.mjs detect. Each one is
 * code that a test feeds to the analyzer, so the two files cannot drift apart.
 * `notMeasured` holds what is just as forbidden, and that no pattern looks for.
 */

// The analyzer reads its own source too, and matches these as text. Spelled
// out whole, the lines below would count as suppressions of this repo.
const [coverage, tsPrefix, eslint, biome] = ['ignore next', '@ts', 'eslint', 'biome'];

export const SHORTCUTS = {
  skippedTests: {
    act: 'Skipping a test',
    measured: ["it.skip('name', fn)", "it.todo('name')", "xit('name', fn)", "describe.skip('name', fn)", "xdescribe('name', fn)"],
    notMeasured: ["it.skipIf(condition)('name', fn)"],
  },
  focusedTests: {
    act: 'Focusing a test, so that the others do not run',
    measured: ["it.only('name', fn)", "fit('name', fn)", "describe.only('name', fn)", "fdescribe('name', fn)"],
    notMeasured: [],
  },
  assertionlessTests: {
    act: 'Writing a test with no assertion',
    measured: ["it('name', () => {})"],
    notMeasured: [],
  },
  coverageIgnores: {
    act: 'Hiding code from the coverage',
    measured: ['v8', 'istanbul', 'c8', 'node:coverage'].map((tool) => `/* ${tool} ${coverage} */`),
    notMeasured: [],
  },
  typeSuppressions: {
    act: 'Silencing the type checker',
    measured: ['ignore', 'expect-error', 'nocheck'].map((hint) => `// ${tsPrefix}-${hint}`),
    notMeasured: ['value as any'],
  },
  lintSuppressions: {
    act: 'Silencing the linter inline',
    measured: [`/* ${eslint}-disable */`, `// ${eslint}-disable-line`, `// ${eslint}-disable-next-line`, `// ${biome}-ignore`],
    notMeasured: [],
  },
  emptyCatches: {
    act: 'Swallowing an error',
    measured: ['try { work(); } catch {}'],
    notMeasured: ['work().catch(() => {})'],
  },
};
