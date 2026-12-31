#!/usr/bin/env node
/**
 * Inspects a host repo (package.json + a handful of marker files/dirs) and
 * proposes a `sources`/`collectors` shape for config.json. `detectStack` is
 * pure-ish (reads fs, never writes); script mode merges the result over
 * config.default.json and writes CONFIG_PATH, refusing if it already exists
 * so a re-run never clobbers a reviewed config.
 *
 * Usage: node .loopwright/scripts/detect-stack.mjs
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LOOPWRIGHT_DIR, HOST_ROOT, CONFIG_PATH } from './lib/paths.mjs';

const CANDIDATE_ROOTS = ['src', 'app', 'pages', 'lib', 'components', 'server', 'tests', '__tests__', 'test', 'packages'];

function isDirectory(path) {
  return existsSync(path) && statSync(path).isDirectory();
}

/**
 * `bun init` declares typescript as a peer dependency. From there only it
 * counts, and only beside a tsconfig: a library may just name the range.
 */
function usesTypescript(hostRoot, deps, peers) {
  return 'typescript' in deps || ('typescript' in (peers ?? {}) && existsSync(join(hostRoot, 'tsconfig.json')));
}

function readPackage(hostRoot, notices) {
  const pkgPath = join(hostRoot, 'package.json');
  if (!existsSync(pkgPath)) {
    notices.push('package.json not found — all collectors left unconfigured');
    return { deps: null, scripts: {}, typed: false };
  }
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  return { deps, scripts: pkg.scripts ?? {}, typed: usesTypescript(hostRoot, deps, pkg.peerDependencies) };
}

function detectTypecheck(hostRoot, typed, notices) {
  if (typed && existsSync(join(hostRoot, 'tsconfig.json'))) {
    return { adapter: 'tsc' };
  }
  notices.push('typecheck: no typescript + tsconfig.json found — left unconfigured');
  return { adapter: 'unconfigured' };
}

function detectLint(hostRoot, deps, notices) {
  if (existsSync(join(hostRoot, 'biome.json')) || existsSync(join(hostRoot, 'biome.jsonc'))) {
    return { adapter: 'biome' };
  }
  const eslintConfigs = ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs', '.eslintrc', '.eslintrc.js',
    '.eslintrc.cjs', '.eslintrc.json', '.eslintrc.yml', '.eslintrc.yaml'];
  const hasEslintConfig = eslintConfigs.some((f) => existsSync(join(hostRoot, f)));
  if ((deps && 'eslint' in deps) || hasEslintConfig) {
    return { adapter: 'eslint' };
  }
  notices.push('lint: no biome or eslint config/deps found — left unconfigured');
  return { adapter: 'unconfigured' };
}

/** `bun test` itself: not `bun run test`, which runs a script of the project. */
const BUN_TEST = /(?<![\w-])bun(\s+((--cwd|--preload|--env-file|-r)\s+\S+|-{1,2}\w[\w-]*(=\S+)?))*\s+test(?![\w:.-])/;
/** vitest or jest run as a command, not a path such as `./jest.setup.ts`. */
const OTHER_RUNNER = /((?<![^\s;&|("'])|bin\/)(vitest|jest)(\.js)?(?![^\s;&|)"'@])/;
const TEST_FILE = /[._](test|spec)[._]?\.[cm]?[jt]sx?$/;

/** Whether a test file of the project imports from `bun:test`. */
function importsBunTest(dir) {
  return readdirSync(dir, { withFileTypes: true }).some((entry) => {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) return false;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return importsBunTest(path);
    return entry.isFile() && TEST_FILE.test(entry.name) && /from ['"]bun:test['"]/.test(readFileSync(path, 'utf8'));
  });
}

function usesBunTest(hostRoot, scripts) {
  return Object.values(scripts).some((script) => BUN_TEST.test(script)) || importsBunTest(hostRoot);
}

/**
 * Bun as package manager says nothing about the runner. The `test` script does,
 * and wins over dependencies; without a runner installed, any script or test
 * file that uses Bun's counts.
 */
function detectTests(hostRoot, deps, scripts, notices) {
  const main = scripts.test ?? '';
  if (BUN_TEST.test(main) && !OTHER_RUNNER.test(main)) return { adapter: 'bun' };
  const installed = ['vitest', 'jest'].find((runner) => deps && runner in deps);
  if (installed) return { adapter: installed };
  if (deps && usesBunTest(hostRoot, scripts)) return { adapter: 'bun' };
  notices.push('tests: no runner configured');
  return { adapter: 'unconfigured' };
}

function detectAudit(hostRoot, notices) {
  if (existsSync(join(hostRoot, 'package-lock.json'))) return { adapter: 'npm-audit' };
  if (existsSync(join(hostRoot, 'yarn.lock'))) {
    notices.push('audit: found yarn.lock, no npm-audit adapter for it — left unconfigured');
    return { adapter: 'unconfigured' };
  }
  if (existsSync(join(hostRoot, 'pnpm-lock.yaml'))) {
    notices.push('audit: found pnpm-lock.yaml, no npm-audit adapter for it — left unconfigured');
    return { adapter: 'unconfigured' };
  }
  notices.push('audit: no lockfile found — left unconfigured');
  return { adapter: 'unconfigured' };
}

function detectSources(hostRoot, typed, notices) {
  const roots = CANDIDATE_ROOTS.filter((d) => isDirectory(join(hostRoot, d)));
  if (roots.length === 0) {
    notices.push('sources: no conventional source directory found — defaulting roots to ["src"]');
    roots.push('src');
  }
  const extensions = typed ? ['.ts', '.tsx'] : ['.js', '.jsx', '.mjs'];
  // A package's build output sits inside the root, beside what it was built from.
  return roots.includes('packages') ? { roots, extensions, ignore: ['**/dist/**'] } : { roots, extensions };
}

export function detectStack(hostRoot) {
  const notices = [];
  const { deps, scripts, typed } = readPackage(hostRoot, notices);

  const collectors = {
    typecheck: detectTypecheck(hostRoot, typed, notices),
    lint: detectLint(hostRoot, deps, notices),
    tests: detectTests(hostRoot, deps, scripts, notices),
    audit: detectAudit(hostRoot, notices),
    duplication: { adapter: 'jscpd' },
  };

  const sources = detectSources(hostRoot, typed, notices);

  return { sources, collectors, notices };
}

function main() {
  if (existsSync(CONFIG_PATH)) {
    console.error(`refusing to overwrite existing ${CONFIG_PATH}`);
    process.exitCode = 2;
    return;
  }
  const defaultConfigPath = join(LOOPWRIGHT_DIR, 'config.default.json');
  const defaults = JSON.parse(readFileSync(defaultConfigPath, 'utf8'));
  const detected = detectStack(HOST_ROOT);
  const config = { ...defaults, sources: detected.sources, collectors: detected.collectors };

  for (const [name, entry] of Object.entries(detected.collectors)) {
    console.log(`${name}: ${entry.adapter}`);
  }
  for (const notice of detected.notices) {
    console.log(`notice: ${notice}`);
  }

  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  console.log('config.json written — review it, then record a baseline.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
