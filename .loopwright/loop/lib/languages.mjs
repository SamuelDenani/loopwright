/** What a file name says about a file: its language, whether it is a test, and the few names that mean something to a survey. */
import { posix } from 'node:path';

const BY_EXTENSION = {
  TypeScript: ['.ts', '.tsx', '.mts', '.cts'],
  JavaScript: ['.js', '.jsx', '.mjs', '.cjs'],
  Python: ['.py'],
  Go: ['.go'],
  Rust: ['.rs'],
  Java: ['.java'],
  Kotlin: ['.kt', '.kts'],
  Scala: ['.scala'],
  Ruby: ['.rb'],
  PHP: ['.php'],
  'C#': ['.cs'],
  Swift: ['.swift'],
  C: ['.c', '.h'],
  'C++': ['.cc', '.cpp', '.cxx', '.hpp', '.hh'],
  Elixir: ['.ex', '.exs'],
  Dart: ['.dart'],
  Haskell: ['.hs'],
  Lua: ['.lua'],
  Zig: ['.zig'],
  Vue: ['.vue'],
  Svelte: ['.svelte'],
};

const LANGUAGE_OF = new Map(Object.entries(BY_EXTENSION).flatMap(([name, exts]) => exts.map((ext) => [ext, name])));

export const languageOfExtension = (ext) => LANGUAGE_OF.get(ext.toLowerCase()) ?? null;
export const languageOf = (path) => languageOfExtension(posix.extname(path));

/** Folders that hold tests, at the top of a repo, and so mirror the folders of the code they test. */
export const TEST_DIRS = ['test', 'tests', '__tests__', 'spec', 'specs'];
const TEST_FOLDERS = [...TEST_DIRS, 'e2e'];
const TEST_NAME = /[._-](?:test|spec)\.\w+$|^test_|(?:Tests?|Spec)\.(?:java|kt|scala|cs|php|swift)$/;

export function isTest(path) {
  const segments = path.split('/');
  const inTestFolder = segments.slice(0, -1).some((segment) => TEST_FOLDERS.includes(segment.toLowerCase()));
  return inTestFolder || TEST_NAME.test(segments.at(-1));
}

/** `billing.test.ts`, `test_billing.py` and `billing_test.go` are all about `billing`. */
export const testSubject = (file) =>
  posix.basename(file).replace(/\.[^.]+$/, '').replace(/[._-](?:test|spec)$/i, '').replace(/^test[._-]/i, '');

/** What nobody wrote and nobody owns: not source, not a candidate for an area. */
const VENDORED = ['node_modules', 'vendor', 'third_party', 'third-party', 'bower_components', 'Pods', '.venv', 'venv', 'site-packages'];
/** A manifest in one of these is a sample for a test, not a package. */
const SAMPLES = [...TEST_DIRS, 'fixtures', '__fixtures__', 'testdata'];

export const segmentsOf = (path) => path.split('/').slice(0, -1);
export const isVendored = (path) => segmentsOf(path).some((segment) => VENDORED.includes(segment));
export const isSample = (path) => segmentsOf(path).some((segment) => SAMPLES.includes(segment));

export const MANIFESTS = [
  'package.json', 'go.mod', 'Cargo.toml', 'pyproject.toml', 'pom.xml', 'build.gradle', 'build.gradle.kts',
  'Gemfile', 'composer.json', 'mix.exs', 'pubspec.yaml', 'Package.swift', 'deno.json',
];
export const isManifest = (path) => MANIFESTS.includes(posix.basename(path)) || path.endsWith('.csproj');

export const LOCKFILES = [
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb', 'go.sum', 'Cargo.lock', 'poetry.lock',
  'uv.lock', 'Pipfile.lock', 'Gemfile.lock', 'composer.lock', 'mix.lock', 'pubspec.lock', 'Package.resolved', 'flake.lock',
];
