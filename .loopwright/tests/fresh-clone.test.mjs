/**
 * Git does not clone `core.hooksPath`, so installing the engine has to set it.
 * A real clone and a real `npm ci`, of an engine whose dependencies were taken
 * out so that it needs no network.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '../..');
const ENGINE = join(REPO, '.loopwright');

let scratch;
let clone;
let env;

function run(cwd, command, ...args) {
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  return { status, output: stdout + stderr };
}

const install = () => run(clone, 'npm', 'ci', '--prefix', '.loopwright', '--offline', '--no-audit', '--no-fund');
const push = () => run(clone, 'git', 'push', 'origin', 'HEAD:refs/heads/task');

function writeHost(host) {
  mkdirSync(join(host, 'src'), { recursive: true });
  cpSync(join(REPO, '.githooks'), join(host, '.githooks'), { recursive: true });
  cpSync(join(ENGINE, 'scripts'), join(host, '.loopwright/scripts'), { recursive: true });
  const engine = JSON.parse(readFileSync(join(ENGINE, 'package.json'), 'utf8'));
  delete engine.dependencies;
  delete engine.devDependencies;
  const config = JSON.parse(readFileSync(join(ENGINE, 'config.default.json'), 'utf8'));
  for (const name of ['typecheck', 'lint', 'tests', 'audit', 'duplication']) config.collectors[name] = { adapter: 'unconfigured' };
  const files = {
    '.loopwright/package.json': engine,
    '.loopwright/package-lock.json': { name: engine.name, lockfileVersion: 3, packages: { '': { name: engine.name, engines: engine.engines } } },
    '.loopwright/config.json': { ...config, sources: { roots: ['src'], extensions: ['.mjs'] } },
  };
  for (const [path, content] of Object.entries(files)) writeFileSync(join(host, path), JSON.stringify(content));
  writeFileSync(join(host, '.gitignore'), '.loopwright/reports/\n.loopwright/node_modules\n');
  writeFileSync(join(host, 'src/a.mjs'), 'export const a = 1;\n');
}

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'lw-clone-'));
  clone = join(scratch, 'clone');
  env = { ...process.env, PATH: [join(scratch, 'bin'), process.env.PATH].join(delimiter), GIT_CONFIG_GLOBAL: join(scratch, 'gitconfig') };
  mkdirSync(join(scratch, 'bin'));
  writeFileSync(join(scratch, 'bin/gh'), '#!/bin/sh\necho "no GitHub here" >&2\nexit 1\n');
  chmodSync(join(scratch, 'bin/gh'), 0o755);
  writeFileSync(env.GIT_CONFIG_GLOBAL, '[user]\nname = t\nemail = t@example.com\n');

  const host = join(scratch, 'host');
  writeHost(host);
  run(host, 'git', 'init', '-q', '-b', 'main');
  run(host, 'git', 'add', '-A');
  run(host, 'git', 'commit', '-qm', 'install loopwright');
  run(scratch, 'git', 'clone', '-q', '--bare', host, 'remote.git');
  run(scratch, 'git', 'clone', '-q', 'remote.git', clone);
});

describe('a fresh clone', { timeout: 60_000 }, () => {
  it('scores its pushes once the engine is installed, and not before', () => {
    expect(push().output).not.toMatch(/local gate/);

    const installed = install();
    expect(installed.status, installed.output).toBe(0);
    // After `npm ci`, which would empty the real folder through the link.
    rmSync(join(clone, '.loopwright/node_modules'), { recursive: true, force: true });
    symlinkSync(join(ENGINE, 'node_modules'), join(clone, '.loopwright/node_modules'));
    run(clone, 'git', 'commit', '-q', '--allow-empty', '-m', 'work');
    expect(push().output).toMatch(/local gate: verdict "pass"/);
  });

  it('still installs from a tarball, with no repo around', () => {
    rmSync(join(clone, '.git'), { recursive: true });
    const installed = install();
    expect(installed.status, installed.output).toBe(0);
  });
});
