import { describe, it, expect } from 'vitest';
import { makeRepo, callLoop } from './support.mjs';
import { SHORTCUTS } from '../../scripts/lib/shortcuts.mjs';

const ACTS = Object.values(SHORTCUTS);
const NOT_MEASURED = 'Forbidden, but not measured by the gate:';

describe('loop shortcuts, in a JavaScript repo', () => {
  const inJavaScript = () => callLoop(['shortcuts'], { root: makeRepo({ '.loopwright/config.json': { collectors: { tests: { adapter: 'vitest' } } } }) });

  it('prints the seven acts, each with every spelling that the gate measures', async () => {
    const { code, out } = await inJavaScript();
    const [measured] = out.split(NOT_MEASURED);
    expect(code).toBe(0);
    expect(ACTS).toHaveLength(7);
    for (const { act, measured: spellings } of ACTS) {
      const line = measured.split('\n').find((entry) => entry.startsWith(`- ${act}: `));
      expect(line, act).toBeDefined();
      for (const spelling of spellings) expect(line).toContain(`\`${spelling}\``);
    }
  });

  it('lists `as any` apart, because the gate does not look for it', async () => {
    const [measured, notMeasured] = (await inJavaScript()).out.split(NOT_MEASURED);
    expect(measured).not.toContain('as any');
    expect(notMeasured).toMatch(new RegExp(`^- ${SHORTCUTS.typeSuppressions.act}: .*as any`, 'm'));
  });
});

describe('loop shortcuts, for what the gate does not count', () => {
  it('lists every spelling that the analyzer counts for nothing (tests/shortcuts.test.mjs runs it on each), and these are named', async () => {
    const [, notMeasured] = (await callLoop(['shortcuts'], { root: makeRepo({ '.loopwright/config.json': { collectors: { tests: { adapter: 'vitest' } } } }) })).out.split(NOT_MEASURED);
    for (const { act, notMeasured: spellings } of ACTS) {
      for (const spelling of spellings) expect(notMeasured, act).toMatch(new RegExp(`^- ${act}: .*\`${spelling.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\``, 'm'));
    }
    expect(ACTS.flatMap(({ notMeasured: spellings }) => spellings)).toEqual(expect.arrayContaining([expect.stringContaining('.skipIf('), expect.stringContaining('.catch(() => {})')]));
  });
});

describe('loop shortcuts, in a repo with no gate', () => {
  const withMap = (map) => callLoop(['shortcuts'], { root: makeRepo(map ? { '.loopwright/map.yml': map } : {}) });

  it('prints the spellings of the map, none of them as measured', async () => {
    const { code, out } = await withMap('shortcuts: { measured: false, acts: { skippedTests: ["t.Skip("], lintSuppressions: ["//nolint"] } }\n');
    const [before, notMeasured] = out.split(NOT_MEASURED);
    expect(code).toBe(0);
    expect(notMeasured).toContain(`- ${SHORTCUTS.skippedTests.act}: \`t.Skip(\``);
    expect(notMeasured).toContain(`- ${SHORTCUTS.lintSuppressions.act}: \`//nolint\``);
    expect(before).not.toContain('t.Skip(');
    expect(out).not.toContain('eslint');
  });

  it('still names the seven acts when nobody has said how they are spelled', async () => {
    const { code, out } = await withMap(null);
    expect(code).toBe(0);
    for (const { act } of ACTS) expect(out).toContain(`- ${act}`);
    expect(out).toMatch(/no spelling is known/);
  });
});
