import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectStack } from '../scripts/detect-stack.mjs';

function host(pkg, files = [], dirs = []) {
  const dir = mkdtempSync(join(tmpdir(), 'lw-host-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
  for (const d of dirs) mkdirSync(join(dir, d), { recursive: true });
  for (const f of files) writeFileSync(join(dir, f), '{}');
  return dir;
}

describe('detectStack', () => {
  it('reads a create-next-app repo: eslint + tsc, no test runner', () => {
    const dir = host(
      { dependencies: { next: '15.0.0', react: '19.0.0' }, devDependencies: { typescript: '^5', eslint: '^9', 'eslint-config-next': '15.0.0' } },
      ['tsconfig.json', 'package-lock.json'], ['app'],
    );
    const result = detectStack(dir);
    expect(result.collectors.typecheck.adapter).toBe('tsc');
    expect(result.collectors.lint.adapter).toBe('eslint');
    expect(result.collectors.tests.adapter).toBe('unconfigured');
    expect(result.collectors.audit.adapter).toBe('npm-audit');
    expect(result.sources).toEqual({ roots: ['app'], extensions: ['.ts', '.tsx'] });
    expect(result.notices.join(' ')).toMatch(/no runner/);
  });

  it('prefers biome config over eslint deps, detects jest', () => {
    const dir = host({ devDependencies: { jest: '^29', eslint: '^9' } }, ['biome.json', 'package-lock.json'], ['src']);
    const result = detectStack(dir);
    expect(result.collectors.lint.adapter).toBe('biome');
    expect(result.collectors.tests.adapter).toBe('jest');
    expect(result.sources.extensions).toEqual(['.js', '.jsx', '.mjs']);
  });

  it('degrades to unconfigured everywhere on a bare repo', () => {
    const dir = host({}, [], []);
    const result = detectStack(dir);
    for (const name of ['typecheck', 'lint', 'tests', 'audit']) {
      expect(result.collectors[name].adapter).toBe('unconfigured');
    }
    expect(result.collectors.duplication.adapter).toBe('jscpd');
  });

  it('does not mistake a plain file named "src" for a source directory', () => {
    const dir = host({}, ['src'], []);
    const result = detectStack(dir);
    expect(result.sources.roots).toEqual(['src']);
    expect(result.notices.join(' ')).toMatch(/no conventional source directory/);
  });

  it('leaves audit unconfigured for a yarn.lock repo — no adapter covers it', () => {
    const dir = host({}, ['yarn.lock'], ['src']);
    const result = detectStack(dir);
    expect(result.collectors.audit.adapter).toBe('unconfigured');
    expect(result.notices.join(' ')).toMatch(/found yarn\.lock/);
  });

  it('leaves audit unconfigured for a pnpm-lock.yaml repo — no adapter covers it', () => {
    const dir = host({}, ['pnpm-lock.yaml'], ['src']);
    const result = detectStack(dir);
    expect(result.collectors.audit.adapter).toBe('unconfigured');
    expect(result.notices.join(' ')).toMatch(/found pnpm-lock\.yaml/);
  });

  it('detects an eslint config file even with no eslint dependency listed', () => {
    const dir = host({}, ['eslint.config.js'], ['src']);
    const result = detectStack(dir);
    expect(result.collectors.lint.adapter).toBe('eslint');
  });

  it('leaves typecheck unconfigured for a typescript dependency with no tsconfig.json', () => {
    const dir = host({ devDependencies: { typescript: '^5' } }, [], ['src']);
    const result = detectStack(dir);
    expect(result.collectors.typecheck.adapter).toBe('unconfigured');
    expect(result.notices.join(' ')).toMatch(/no typescript \+ tsconfig\.json/);
  });
});

describe('detectStack on a project with bun', () => {
  const tests = (pkg, files = {}) => {
    const dir = host(pkg);
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    return detectStack(dir).collectors.tests.adapter;
  };
  const imports = "import { test } from 'bun:test';\n";

  it.each([
    'bun test',
    'bun test --timeout 20000',
    'NODE_ENV=test bun --bun test src',
    'tsc && bun test',
    'bun test --preload ./jest.setup.ts',
    'bun --env-file=.env.test test',
    'bun -b test',
    'bun --cwd packages/a test',
  ])(
    'reads `%s` as the test script',
    (script) => expect(tests({ scripts: { test: script }, devDependencies: { jest: '^29' } })).toBe('bun'),
  );

  it('follows the test script over a runner left in the dependencies', () => {
    expect(tests({ scripts: { test: 'bun test' }, devDependencies: { vitest: '^4' } })).toBe('bun');
  });

  it.each([
    ['vitest run', 'vitest'],
    ['bun run test:unit', 'vitest'],
    ['bun --bun vitest', 'vitest'],
    ['bunx vitest', 'vitest'],
    ['vitest run && bun test scripts', 'vitest'],
    ['node_modules/.bin/vitest && bun test scripts', 'vitest'],
    ['vitest&&bun test e2e', 'vitest'],
    ['vitest;bun test e2e', 'vitest'],
    ['concurrently "vitest run" "bun test e2e"', 'vitest'],
    ['bunx vitest@3 && bun test e2e', 'vitest'],
    ['node node_modules/vitest/bin/vitest.js && bun test e2e', 'vitest'],
  ])('keeps vitest when the test script is `%s`, whatever installs the packages', (script, expected) => {
    expect(tests({ scripts: { test: script }, devDependencies: { vitest: '^4' } }, { 'bun.lock': '' })).toBe(expected);
  });

  it('keeps jest under bun as package manager', () => {
    expect(tests({ scripts: { test: 'jest' }, devDependencies: { jest: '^29' } }, { 'bun.lock': '' })).toBe('jest');
  });

  it('does not read a lockfile or bun types as a test runner', () => {
    expect(tests({ scripts: { test: 'node --test', build: 'bun build' }, devDependencies: { '@types/bun': '1' } }, { 'bun.lock': '' })).toBe('unconfigured');
  });

  it('finds bun test in another script when no runner is installed', () => {
    expect(tests({ scripts: { test: 'bun run test:unit', 'test:unit': 'bun test' } })).toBe('bun');
  });

  it('finds bun test in a test file when no script says it', () => {
    expect(tests({}, { 'packages/a/src/x.test.ts': imports })).toBe('bun');
  });

  it('ignores bun tests that belong to a dependency or to the engine', () => {
    expect(tests({}, { 'node_modules/a/x.test.ts': imports, '.loopwright/x.test.ts': imports })).toBe('unconfigured');
  });
});

describe('detectStack on a monorepo', () => {
  it('reads typescript declared only as a peer dependency', () => {
    const result = detectStack(host({ peerDependencies: { typescript: '^5' } }, ['tsconfig.json'], ['src']));
    expect(result.collectors.typecheck.adapter).toBe('tsc');
    expect(result.sources.extensions).toEqual(['.ts', '.tsx']);
  });

  it('keeps a JavaScript project whose only trace of typescript is a peer range', () => {
    const result = detectStack(host({ peerDependencies: { typescript: '>=5' } }, [], ['src']));
    expect(result.sources.extensions).toEqual(['.js', '.jsx', '.mjs']);
  });

  it('does not install a runner from a peer dependency', () => {
    const result = detectStack(host({ peerDependencies: { vitest: '^4' } }, [], ['src']));
    expect(result.collectors.tests.adapter).toBe('unconfigured');
  });

  it('measures the code under packages/, and not what it builds', () => {
    const result = detectStack(host({ workspaces: ['packages/*'] }, [], ['packages/a/src', 'scripts']));
    expect(result.sources.roots).toEqual(['packages']);
    expect(result.sources.ignore).toEqual(['**/dist/**']);
  });
});
