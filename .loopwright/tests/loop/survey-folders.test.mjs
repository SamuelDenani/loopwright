import { describe, it, expect } from 'vitest';
import { byId, numbered, surveyOf } from './survey-support.mjs';

const plain = {
  ...numbered('src/core', 20, '.ts'),
  ...numbered('src/ui', 12, '.ts'),
  ...numbered('src/auth', 8, '.ts'),
  ...numbered('src/billing', 6, '.ts'),
  ...numbered('src/utils', 3, '.ts'),
  ...numbered('src/misc', 2, '.ts'),
  'src/index.ts': 'export {}\n',
  'src/types.ts': 'export {}\n',
  'tests/auth/login.test.ts': 'it()\n',
  'tests/auth/logout.test.ts': 'it()\n',
  'tests/billing.test.ts': 'it()\n',
  'tests/other.test.ts': 'it()\n',
  'src/ui/ui.test.ts': 'it()\n',
};

describe('survey of a plain repo with a src folder', () => {
  it('makes one area of each folder with five source files or more, and lists the rest as unplaced', () => {
    const result = surveyOf(plain);
    expect(result.areas.map(({ id }) => id)).toEqual(['auth', 'billing', 'core', 'ui']);
    expect(byId(result).core).toMatchObject({ paths: ['src/core/**'], origin: 'folder', sourceFiles: 20 });
    expect(result.unplaced).toEqual([
      'src/index.ts', 'src/misc/f1.ts', 'src/misc/f2.ts', 'src/types.ts',
      'src/utils/f1.ts', 'src/utils/f2.ts', 'src/utils/f3.ts',
    ]);
    expect(result.unplacedTests).toEqual(['tests/other.test.ts']);
  });

  it('joins the tests that mirror a folder, as a folder or as a file', () => {
    const { areas } = surveyOf(plain);
    expect(areas.find(({ id }) => id === 'auth').paths).toEqual(['src/auth/**', 'tests/auth/**']);
    expect(areas.find(({ id }) => id === 'billing').paths).toEqual(['src/billing/**', 'tests/billing.test.ts']);
    expect(areas.find(({ id }) => id === 'ui').paths).toEqual(['src/ui/**']);
  });

  it('does not count a test file as a source file of its folder', () => {
    const { areas } = surveyOf({ ...numbered('src/a', 4, '.ts'), 'src/a/a.test.ts': 'it()\n', ...numbered('src/b', 40, '.ts') });
    expect(areas.map(({ id }) => id)).toEqual(['b']);
  });

});

describe('survey of a plain repo with another layout', () => {
  it('takes the folders under cmd, internal and pkg for a Go repo, whatever its depth', () => {
    const result = surveyOf({
      'go.mod': 'module x\n', ...numbered('cmd/server', 6, '.go'), ...numbered('internal/db', 14, '.go'),
      ...numbered('internal/api', 14, '.go'), ...numbered('pkg/money', 8, '.go'), 'main.go': 'package main\n',
    });
    expect(result.areas.map(({ id }) => id)).toEqual(['api', 'db', 'money', 'server']);
    expect(result.unplaced).toEqual(['main.go']);
  });

  it('goes down into the one folder that holds everything', () => {
    const result = surveyOf({ ...numbered('shop/api', 15, '.py'), ...numbered('shop/db', 15, '.py'), ...numbered('shop/cli', 15, '.py'), 'shop/__init__.py': '' });
    expect(result.areas.map(({ id }) => id)).toEqual(['api', 'cli', 'db']);
    expect(result.unplaced).toEqual(['shop/__init__.py']);
  });

  it('gives a name to folders that would share one, and to one with an accent and a space', () => {
    const result = surveyOf({ ...numbered('src/caf\u00e9 \u00fcn\u00ef', 20, '.ts'), ...numbered('lib/util', 20, '.ts'), ...numbered('src/util', 20, '.ts') });
    expect(result.areas.map(({ id }) => id)).toEqual(['cafe-uni', 'lib-util', 'src-util']);
    expect(byId(result)['cafe-uni'].paths).toEqual(['src/caf\u00e9 \u00fcn\u00ef/**']);
  });

  it('makes one area of a repo with no folder of five files', () => {
    const result = surveyOf(numbered('.', 50, '.py'));
    expect(result.areas).toMatchObject([{ id: 'main', paths: ['**'], origin: 'repo', sourceFiles: 50 }]);
    expect(result.unplaced).toEqual([]);
  });
});

describe('survey of a small repo', () => {
  it('makes one area that covers it', () => {
    const result = surveyOf({ ...numbered('src/a', 5, '.ts'), ...numbered('src/b', 5, '.ts'), ...numbered('tests', 2, '.ts') });
    expect(result.areas).toMatchObject([{ id: 'main', paths: ['**'], stack: ['TypeScript'], origin: 'repo', sourceFiles: 10 }]);
    expect(result.unplaced).toEqual([]);
  });
});
