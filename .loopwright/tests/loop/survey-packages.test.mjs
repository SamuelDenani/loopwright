import { describe, it, expect } from 'vitest';
import { byId, numbered, surveyOf } from './survey-support.mjs';

const pkg = (name, extra = {}) => ({ name, ...extra });
const idsOf = (result) => result.areas.map(({ id }) => id);

const npmPackages = {
  ...numbered('packages/web', 3, '.ts'),
  ...numbered('packages/api', 3, '.ts'),
  ...numbered('packages/old', 3, '.ts'),
  'packages/web/package.json': pkg('web'),
  'packages/api/package.json': pkg('api'),
  'packages/old/package.json': pkg('old'),
  'packages/notes/readme.md': 'no manifest here',
  'scripts/build.js': 'build()\n',
};

describe('survey of a repo with npm, yarn or pnpm workspaces', () => {
  it('makes one area per package of npm workspaces, and leaves out what is excluded', () => {
    const result = surveyOf({ ...npmPackages, 'package.json': { workspaces: ['packages/*', '!packages/old'] } });
    expect(idsOf(result)).toEqual(['api', 'web']);
    expect(byId(result).web).toMatchObject({ paths: ['packages/web/**'], stack: ['TypeScript'], origin: 'workspace', sourceFiles: 3 });
    expect(result.unplaced).toContain('scripts/build.js');
    expect(result.unplaced).toContain('packages/old/f1.ts');
  });

  it('reads the object form of yarn workspaces', () => {
    const result = surveyOf({ ...npmPackages, 'package.json': { workspaces: { packages: ['packages/web', 'packages/api'] } } });
    expect(idsOf(result)).toEqual(['api', 'web']);
  });

  it('reads pnpm-workspace.yaml, with a negated entry', () => {
    const yaml = "packages:\n  - 'packages/**'\n  - '!packages/old'\n";
    const result = surveyOf({ ...npmPackages, 'package.json': { name: 'root' }, 'pnpm-workspace.yaml': yaml });
    expect(idsOf(result)).toEqual(['api', 'web']);
  });

});

describe('survey of a repo with go.work or a Cargo workspace', () => {
  it('reads the use lines of go.work, in a block and alone', () => {
    const result = surveyOf({
      'go.work': 'go 1.22\n\n// the services\nuse (\n\t./svc/orders // main\n\t"./svc/billing"\n)\nuse ./tools/gen\n',
      ...numbered('svc/orders', 3, '.go'),
      ...numbered('svc/billing', 3, '.go'),
      ...numbered('tools/gen', 2, '.go'),
      ...numbered('svc/unlisted', 2, '.go'),
      'svc/orders/go.mod': 'module orders\n',
      'svc/billing/go.mod': 'module billing\n',
      'tools/gen/go.mod': 'module gen\n',
      'svc/unlisted/go.mod': 'module unlisted\n',
    });
    expect(idsOf(result)).toEqual(['billing', 'gen', 'orders']);
    expect(byId(result).orders.stack).toEqual(['Go']);
  });

  it('reads the members and the exclude of a Cargo workspace', () => {
    const toml = '[workspace]\nresolver = "2"\nmembers = [\n  "crates/*", # all of them\n  "xtask",\n]\nexclude = ["crates/skip"]\n\n[workspace.dependencies]\nserde = "1"\n';
    const result = surveyOf({
      'Cargo.toml': toml,
      ...numbered('crates/core', 3, '.rs'),
      ...numbered('crates/cli', 3, '.rs'),
      ...numbered('crates/skip', 3, '.rs'),
      ...numbered('xtask', 2, '.rs'),
      'crates/core/Cargo.toml': '[package]\nname = "core"\n',
      'crates/cli/Cargo.toml': '[package]\nname = "cli"\n',
      'crates/skip/Cargo.toml': '[package]\nname = "skip"\n',
      'xtask/Cargo.toml': '[package]\nname = "xtask"\n',
    });
    expect(idsOf(result)).toEqual(['cli', 'core', 'xtask']);
    expect(byId(result).cli.stack).toEqual(['Rust']);
  });
});

describe('survey of a repo with manifests and no workspace', () => {
  it('finds a manifest of any language up to three levels down, and no deeper', () => {
    const result = surveyOf({
      ...numbered('web', 2, '.ts'), 'web/package.json': pkg('web'),
      ...numbered('svc/orders', 2, '.go'), 'svc/orders/go.mod': 'module orders\n',
      ...numbered('a/b/engine', 2, '.rs'), 'a/b/engine/Cargo.toml': '[package]\n',
      ...numbered('a/b/c/d', 2, '.py'), 'a/b/c/d/pyproject.toml': '[project]\n',
      ...numbered('tests/fixtures/sample', 2, '.js'), 'tests/fixtures/sample/package.json': pkg('sample'),
    });
    expect(idsOf(result)).toEqual(['engine', 'orders', 'web']);
    expect(byId(result).engine.paths).toEqual(['a/b/engine/**']);
  });

  it('never makes an area of a package inside another one, and says so', () => {
    const result = surveyOf({
      ...numbered('svc/orders', 2, '.go'), 'svc/orders/go.mod': 'module orders\n',
      ...numbered('svc/orders/gen', 2, '.go'), 'svc/orders/gen/go.mod': 'module gen\n',
      ...numbered('web', 2, '.ts'), 'web/package.json': pkg('web'),
    });
    expect(idsOf(result)).toEqual(['orders', 'web']);
    expect(byId(result).orders.sourceFiles).toBe(4);
    expect(result.notes.join('\n')).toMatch(/svc\/orders\/gen.*svc\/orders/);
  });

});

describe('survey of a repo with manifests that are not all areas', () => {
  it('does not take a manifest at the root for an area', () => {
    const result = surveyOf({
      'package.json': pkg('root'), ...numbered('tools', 2, '.js'),
      ...numbered('web', 2, '.ts'), 'web/package.json': pkg('web'),
      ...numbered('api', 2, '.ts'), 'api/package.json': pkg('api'),
    });
    expect(idsOf(result)).toEqual(['api', 'web']);
    expect(result.unplaced).toEqual(['tools/f1.js', 'tools/f2.js']);
  });

  it('tells two packages with one folder name apart', () => {
    const result = surveyOf({
      ...numbered('apps/utils', 2, '.ts'), 'apps/utils/package.json': pkg('a'),
      ...numbered('libs/utils', 2, '.ts'), 'libs/utils/package.json': pkg('b'),
    });
    expect(idsOf(result)).toEqual(['apps-utils', 'libs-utils']);
  });

  it('does not let the tests that mirror a package run into another package', () => {
    const result = surveyOf({
      'package.json': { workspaces: ['libs/auth', 'tests/auth/helpers'] },
      ...numbered('libs/auth', 2, '.ts'), 'libs/auth/package.json': pkg('auth'),
      ...numbered('tests/auth/helpers', 2, '.ts'), 'tests/auth/helpers/package.json': pkg('helpers'),
      'tests/auth/login.test.ts': 'it()\n',
    });
    expect(byId(result).auth.paths).toEqual(['libs/auth/**']);
    expect(result.unplacedTests).toEqual(['tests/auth/login.test.ts']);
  });

  it('does not take three samples for the areas of a repo whose code is elsewhere', () => {
    const result = surveyOf({
      'pyproject.toml': '[project]\n', ...numbered('src/flask', 24, '.py'),
      ...numbered('examples/a', 2, '.py'), 'examples/a/pyproject.toml': '[project]\n',
      ...numbered('examples/b', 2, '.py'), 'examples/b/pyproject.toml': '[project]\n',
    });
    expect(idsOf(result)).toEqual(['main']);
    expect(result.notes.join('\n')).toMatch(/Found 2 manifests \(examples\/a, examples\/b\).*4 of 28/);
  });
});
