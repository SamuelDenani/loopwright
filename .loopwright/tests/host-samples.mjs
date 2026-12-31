/**
 * One sample line for every spelling that a pattern of host-facts.mjs holds, so
 * that taking an alternative out of a pattern leaves a sample uncaught, and a
 * test fails. The suppressions are put together, because the analyzer reads
 * this file as text too.
 */
import { PIECES } from './host-facts.mjs';

const { ts, eslint, biome, v8, istanbul, c8 } = PIECES;

export const SAMPLES = {
  'package manager or script': [
    'npm run lint', 'pnpm test', 'yarn exec tool', 'bun install', 'yarn add pkg', 'bun start', 'npm build', 'pnpm lint', 'npm ci',
    'npm i', 'npm t', 'npm audit', 'npm publish', 'pnpm dlx tool', 'pnpm -r test', 'pnpm --filter pkg test',
    'bun run x', 'yarn test', 'bun build', 'yarn lint', 'yarn dev', 'yarn dlx tool', 'yarn workspace pkg test', 'bun x tool',
    'npx tool', 'pnpx tool', 'bunx tool',
  ],
  'test runner, linter or compiler': [
    'vitest run', 'jest --ci', 'mocha spec', 'pytest -q', 'rspec spec', 'phpunit', 'gradle test', 'mvn test', 'dotnet test', 'tsc --noEmit',
    'eslint .', 'prettier --check', 'ruff check', 'flake8 pkg', 'mypy pkg', 'pylint pkg', 'rubocop', 'cargo clippy', 'golangci-lint run',
    'biome check', 'jscpd src',
  ],
  'build tool command': [
    'make test', 'make build', 'make lint', 'make check', 'make all', 'make clean', 'make install', 'make ci', 'make fmt', 'make vet',
    './gradlew build', './mvnw verify', 'cargo test', 'cargo build', 'cargo check', 'cargo fmt', 'cargo run', 'go test ./...',
    'go vet ./...', 'go build ./...',
  ],
  'suppression or skip, as one language spells it': [
    'it.only(name, fn)', 'it.skip(name, fn)', 'xit(name, fn)', 'fit(name, fn)', 'xdescribe(name, fn)', 'fdescribe(name, fn)',
    'cast it as any', `// ${ts}-ignore`, `/* ${eslint}-disable */`, `// ${biome}-ignore lint`, `/* ${istanbul} ignore next */`,
    `/* ${v8} ignore next */`, `/* ${c8} ignore next */`, 'x = f()  # type: ignore', 'x = f()  # noqa', '// nolint', 't.Skip("why")',
    '#[ignore]', '#[allow(dead_code)]', '@Disabled', '@Ignore', '@SuppressWarnings("unchecked")', '# pragma: no cover', 'try { f(); } catch {}',
    'except: pass',
  ],
  'path of the host': ['src/a', 'test/a', 'tests/a', 'lib/a', 'app/a', 'pkg/a', 'cmd/a', 'internal/a'],
  'file of one language': [
    'a.ts', 'a.tsx', 'a.js', 'a.jsx', 'a.go', 'a.py', 'a.rs', 'a.java', 'a.kt', 'a.rb', 'a.php', 'a.cs', 'a.swift',
  ],
  'manifest or config of one ecosystem': [
    'package.json', 'package-lock.json', 'tsconfig.json', 'go.mod', 'go.sum', 'Cargo.toml', 'Cargo.lock', 'pyproject.toml',
    'requirements.txt', 'pom.xml', 'build.gradle', 'Gemfile', 'composer.json', 'Makefile',
  ],
  'rule or idiom of one codebase': ['money', 'cents', 'pure function', 'pure functions', 'plain data'],
};
