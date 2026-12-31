/** What installing the engine does to the hooks of a repo. Real git, scratch repos. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let host;

vi.mock('../scripts/lib/paths.mjs', () => ({
  get HOST_ROOT() { return host; },
  get CONFIG_PATH() { return join(host, '.loopwright/config.json'); },
}));

const { wireHooks } = await import('../scripts/wire-hooks.mjs');

const git = (...args) => spawnSync('git', args, { cwd: host, encoding: 'utf8' }).stdout.trim();
const hooksPath = () => git('config', 'core.hooksPath');

/** Runs it and returns what it printed. */
function wire() {
  const lines = [];
  const log = vi.spyOn(console, 'log').mockImplementation((line) => lines.push(line));
  wireHooks();
  log.mockRestore();
  return lines.join('\n');
}

beforeEach(() => {
  host = mkdtempSync(join(tmpdir(), 'lw-wire-'));
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(host, 'gitconfig'));
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  mkdirSync(join(host, '.githooks'));
  mkdirSync(join(host, '.loopwright'));
  writeFileSync(join(host, '.loopwright/config.json'), '{}');
  git('init', '-q');
});

afterEach(() => vi.unstubAllEnvs());

describe('a repo with no hooks of its own', () => {
  it('gets the loopwright ones, once', () => {
    expect(hooksPath()).toBe('');
    expect(wire()).toMatch(/hooks are on/);
    expect(hooksPath()).toBe('.githooks');
    expect(wire()).toBe('');
  });

  it('gets them from a linked worktree too', () => {
    writeFileSync(join(host, '.githooks/pre-push'), '');
    git('add', '.githooks', '.loopwright');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'hooks');
    const tree = join(host, 'tree');
    git('worktree', 'add', '-q', tree, '-b', 'task');
    host = tree;
    wire();
    expect(hooksPath()).toBe('.githooks');
  });
});

describe('a repo with hooks of its own', () => {
  it.each(['--local', '--global'])('keeps a core.hooksPath set with %s, and is told how to chain ours', (scope) => {
    git('config', scope, 'core.hooksPath', '.husky');
    const output = wire();
    expect(hooksPath()).toBe('.husky');
    expect(output).toMatch(/not active/);
    expect(output).toContain('.husky');
    expect(output).toContain('.githooks/pre-push "$@"');
  });

  it('keeps a hook that lives in .git/hooks', () => {
    mkdirSync(join(host, '.git/hooks'), { recursive: true });
    writeFileSync(join(host, '.git/hooks/pre-push'), '#!/bin/sh\n');
    expect(wire()).toMatch(/not active/);
    expect(hooksPath()).toBe('');
  });

  it('is told nothing when it already calls ours', () => {
    mkdirSync(join(host, '.husky/_'), { recursive: true });
    writeFileSync(join(host, '.husky/pre-push'), '.githooks/pre-push "$@"\n');
    git('config', 'core.hooksPath', '.husky/_');
    expect(wire()).toBe('');
    expect(hooksPath()).toBe('.husky/_');
  });
});

describe('where there is nothing to configure', () => {
  it('leaves a repo with no gate alone, even one that has a .githooks folder of its own', () => {
    rmSync(join(host, '.loopwright/config.json'));
    expect(wire()).toBe('');
    expect(hooksPath()).toBe('');
  });

  it('leaves a repo alone when loopwright is not at its root', () => {
    const outer = host;
    host = join(outer, 'nested');
    mkdirSync(join(host, '.githooks'), { recursive: true });
    expect(wire()).toBe('');
    expect(hooksPath()).toBe('');
  });

  it('does nothing outside a repo, or without git', () => {
    host = mkdtempSync(join(tmpdir(), 'lw-tarball-'));
    mkdirSync(join(host, '.githooks'));
    expect(wire()).toBe('');
    vi.stubEnv('PATH', host);
    expect(wire()).toBe('');
  });
});
