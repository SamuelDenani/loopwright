import { describe, it, expect } from 'vitest';
import { byId, numbered, surveyOf } from './survey-support.mjs';

// Shaped like this repo: the code sits under a hidden folder that the config names.
const ENGINE = {
  sources: { roots: ['.loopwright/scripts', '.loopwright/loop', '.loopwright/tests'], extensions: ['.mjs'], ignore: ['**/fixtures/**'] },
  collectors: { tests: { adapter: 'vitest' } },
};
const engine = (scripts, loop) => ({
  '.loopwright/config.json': ENGINE,
  '.loopwright/package.json': { name: 'engine' },
  '.loopwright/node_modules/dep/index.mjs': 'export {}\n',
  '.claude/hooks/run.mjs': 'export {}\n',
  'eslint.config.js': 'export default []\n',
  'docs/guide.md': '# guide\n',
  ...numbered('.loopwright/tests', 5, '.test.mjs', 'it()\n'),
  ...numbered('.loopwright/tests/fixtures', 3, '.mjs'),
  ...scripts,
  ...loop,
});

describe('survey with a gate whose config names the source roots', () => {
  const big = engine(
    { ...numbered('.loopwright/scripts/lib', 12, '.mjs'), ...numbered('.loopwright/scripts/adapters', 12, '.mjs'), ...numbered('.loopwright/scripts', 4, '.mjs') },
    { ...numbered('.loopwright/loop/lib', 12, '.mjs'), ...numbered('.loopwright/loop/commands', 3, '.mjs') },
  );

  it('runs the folder rule under those roots, in a folder that is otherwise left out', () => {
    const result = surveyOf(big);
    expect(result.areas.map(({ id }) => id)).toEqual(['adapters', 'loopwright-loop-lib', 'loopwright-scripts-lib']);
    expect(byId(result).adapters.paths).toEqual(['.loopwright/scripts/adapters/**']);
  });

  it('leaves out the rest of .loopwright, .claude, vendored folders and what the config ignores', () => {
    const everything = JSON.stringify(surveyOf(big));
    for (const left of ['config.json', 'node_modules', '.claude', 'fixtures']) expect(everything).not.toContain(left);
  });

  it('still shows the source files that no area covers, those outside the roots among them', () => {
    const { unplaced, unplacedTests } = surveyOf(big);
    expect(unplaced).toContain('eslint.config.js');
    expect(unplaced).toContain('.loopwright/loop/commands/f1.mjs');
    expect(unplaced).toContain('.loopwright/scripts/f1.mjs');
    expect(unplacedTests).toHaveLength(5);
  });

  it('is one area when the roots hold fewer than 40 source files, and counts only those', () => {
    const result = surveyOf(engine(numbered('.loopwright/scripts/lib', 20, '.mjs'), numbered('.loopwright/loop/lib', 10, '.mjs')));
    expect(result.areas).toMatchObject([{ id: 'main', paths: ['**'], stack: ['JavaScript'], sourceFiles: 30 }]);
    expect(result.unplaced).toEqual([]);
    expect(result.languages).toEqual([{ name: 'JavaScript', files: 36 }]);
  });
});

describe('survey with a gate in an ordinary repo', () => {
  const hostConfig = (sources) => ({ '.loopwright/config.json': { sources, collectors: { tests: { adapter: 'vitest' } } } });
  const host = { ...numbered('src/a', 25, '.ts'), ...numbered('src/b', 25, '.ts'), ...numbered('lib/z', 10, '.ts'), 'scripts/x.ts': 'x\n' };

  it('takes the folders under the roots of the config and not the built-in ones', () => {
    const result = surveyOf({ ...host, ...hostConfig({ roots: ['src'], extensions: ['.ts'] }) });
    expect(result.areas.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(result.unplaced).toContain('lib/z/f1.ts');
    expect(result.unplaced).toContain('scripts/x.ts');
  });

  it('falls back to the built-in roots when the config names none', () => {
    const result = surveyOf({ ...host, ...hostConfig({ extensions: ['.ts'] }) });
    expect(result.areas.map(({ id }) => id)).toEqual(['a', 'b', 'z']);
  });
});
