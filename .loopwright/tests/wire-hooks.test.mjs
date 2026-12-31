/**
 * Git does not clone `core.hooksPath`, so installing the engine sets it. Real
 * clones and a real `npm ci`, of an engine whose dependencies were taken out
 * so that it needs no network.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '../..');
const UNCONFIGURED = { adapter: 'unconfigured' };

let scratch;
let clone;
let env;

function run(command, args, cwd = clone) {
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  return { status, output: stdout + stderr };
}

const git = (...args) => run('git', args);
const install = (cwd = clone, ...flags) => run('npm', ['ci', '--prefix', '.loopwright', '--offline', '--no-audit', '--no-fund', ...flags], cwd);
const hooksPath = () => git('config', 'core.hooksPath').output.trim();

function writeHost(host) {
  mkdirSync(join(host, 'src'), { recursive: true });
  mkdirSync(join(host, '.loopwright'));
  cpSync(join(REPO, '.githooks'), join(host, '.githooks'), { recursive: true });
  cpSync(join(REPO, '.loopwright/scripts'), join(host, '.loopwright/scripts'), { recursive: true });

  const engine = JSON.parse(readFileSync(join(REPO, '.loopwright/package.json'), 'utf8'));
  delete engine.dependencies;
  delete engine.devDependencies;
  writeFileSync(join(host, '.loopwright/package.json'), JSON.stringify(engine));
  const lock = { name: engine.name, lockfileVersion: 3, requires: true, packages: { '': { name: engine.name, engines: engine.engines } } };
  writeFileSync(join(host, '.loopwright/package-lock.json'), JSON.stringify(lock));

  const config = JSON.parse(readFileSync(join(REPO, '.loopwright/config.default.json'), 'utf8'));
  config.sources = { roots: ['src'], extensions: ['.mjs'] };
  config.collectors = Object.fromEntries(['typecheck', 'lint', 'tests', 'audit', 'duplication'].map((name) => [name, UNCONFIGURED]));
  writeFileSync(join(host, '.loopwright/config.json'), JSON.stringify(config));
  writeFileSync(join(host, '.gitignore'), '.loopwright/reports/\n.loopwright/node_modules\n');
  writeFileSync(join(host, 'src/a.mjs'), 'export const a = 1;\n');
}

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'lw-clone-'));
  clone = join(scratch, 'clone');
  const host = join(scratch, 'host');
  mkdirSync(join(scratch, 'bin'));
  writeFileSync(join(scratch, 'bin/gh'), '#!/bin/sh\necho "no GitHub here" >&2\nexit 1\n');
  chmodSync(join(scratch, 'bin/gh'), 0o755);
  env = {
    ...process.env,
    PATH: [join(scratch, 'bin'), process.env.PATH].join(delimiter),
    GIT_CONFIG_GLOBAL: join(scratch, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
  };
  writeHost(host);
  run('git', ['init', '-q', '-b', 'main'], host);
  run('git', ['add', '-A'], host);
  run('git', ['commit', '-qm', 'install loopwright'], host);
  run('git', ['clone', '-q', '--bare', host, join(scratch, 'remote.git')], scratch);
  run('git', ['clone', '-q', join(scratch, 'remote.git'), clone], scratch);
});

describe('installing the engine in a fresh clone', { timeout: 60_000 }, () => {
  it('turns the hooks on, and the next push is scored', () => {
    expect(hooksPath()).toBe('');
    const installed = install();
    expect(installed.status, installed.output).toBe(0);
    expect(hooksPath()).toBe('.githooks');

    // After `npm ci`, which would empty the real folder through the link.
    rmSync(join(clone, '.loopwright/node_modules'), { recursive: true, force: true });
    symlinkSync(join(REPO, '.loopwright/node_modules'), join(clone, '.loopwright/node_modules'));
    git('commit', '-q', '--allow-empty', '-m', 'work');
    expect(git('push', 'origin', 'HEAD:refs/heads/task').output).toMatch(/local gate: verdict "pass"/);
  });

  it('is quiet when run again', () => {
    install();
    const again = install();
    expect(hooksPath()).toBe('.githooks');
    expect(again.output).not.toMatch(/not active/);
  });

  it('works in a linked worktree', () => {
    git('worktree', 'add', '-q', join(scratch, 'tree'), '-b', 'task');
    expect(install(join(scratch, 'tree')).status).toBe(0);
    expect(hooksPath()).toBe('.githooks');
  });
});

describe('hooks the project already has', { timeout: 60_000 }, () => {
  it.each(['--local', '--global'])('keeps a core.hooksPath set with %s, and says the loopwright hooks are not active', (scope) => {
    git('config', scope, 'core.hooksPath', '.husky');
    const { status, output } = install();
    expect(status).toBe(0);
    expect(hooksPath()).toBe('.husky');
    expect(output).toMatch(/not active/);
    expect(output).toContain('.husky');
    expect(output).toContain('.githooks/pre-push "$@"');
  });

  it('says nothing when the project already calls the loopwright hook', () => {
    mkdirSync(join(clone, '.husky/_'), { recursive: true });
    writeFileSync(join(clone, '.husky/pre-push'), '.githooks/pre-push "$@"\n');
    git('config', 'core.hooksPath', '.husky/_');
    expect(install().output).not.toMatch(/not active/);
    expect(hooksPath()).toBe('.husky/_');
  });

  it('does not switch off a hook that lives in .git/hooks', () => {
    writeFileSync(join(clone, '.git/hooks/pre-push'), '#!/bin/sh\n');
    const { status, output } = install();
    expect(status).toBe(0);
    expect(hooksPath()).toBe('');
    expect(output).toMatch(/not active/);
  });
});

describe('outside a clone', { timeout: 60_000 }, () => {
  it('installs from a tarball, with no git repo around', () => {
    rmSync(join(clone, '.git'), { recursive: true });
    const { status, output } = install();
    expect(status, output).toBe(0);
    expect(existsSync(join(clone, '.git'))).toBe(false);
  });

  it('installs where there is no git at all', () => {
    const bin = join(scratch, 'no-git');
    mkdirSync(bin);
    symlinkSync(process.execPath, join(bin, 'node'));
    symlinkSync('/bin/sh', join(bin, 'sh'));
    const script = join(clone, '.loopwright/scripts/wire-hooks.mjs');
    const { status, stderr } = spawnSync(join(bin, 'node'), [script], { cwd: clone, env: { ...env, PATH: bin }, encoding: 'utf8' });
    expect(status, stderr).toBe(0);
  });

  it('leaves a repo alone when loopwright is not at its root', () => {
    const outer = join(scratch, 'outer');
    mkdirSync(outer);
    run('git', ['init', '-q'], outer);
    cpSync(clone, join(outer, 'nested'), { recursive: true, filter: (path) => !path.endsWith('/.git') });
    expect(install(join(outer, 'nested')).status).toBe(0);
    expect(run('git', ['config', 'core.hooksPath'], outer).output).toBe('');
  });
});
