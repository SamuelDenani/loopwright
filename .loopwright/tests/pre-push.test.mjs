/**
 * End to end: a real `git push` through the real hook and the real engine,
 * into a bare repo. Only `gh` is faked, and it refuses a commit the remote
 * does not have, as GitHub does.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '../..');
const GH = `#!/usr/bin/env bash
sha=$(printf '%s\\n' "$@" | sed -n 's#.*/statuses/##p')
git --git-dir="$REMOTE" cat-file -e "$sha" 2>/dev/null || { echo "No commit found for SHA: $sha" >&2; exit 1; }
echo "$*" >> "$GH_LOG"
`;

let scratch;
let host;
let env;

function git(...args) {
  return spawnSync('git', args, { cwd: host, env, encoding: 'utf8' });
}

function commit(relativePath, content) {
  writeFileSync(join(host, relativePath), content);
  git('add', '-A');
  // Past the pre-commit hook, which would reject the bait before the gate saw it.
  const { status, stderr } = git('commit', '--no-verify', '-qm', `add ${relativePath}`);
  if (status !== 0) throw new Error(stderr);
  return git('rev-parse', 'HEAD').stdout.trim();
}

const published = () => (existsSync(env.GH_LOG) ? readFileSync(env.GH_LOG, 'utf8').trim().split('\n') : []);
const remoteHead = () => spawnSync('git', ['--git-dir', env.REMOTE, 'rev-parse', 'refs/heads/task'], { encoding: 'utf8' }).stdout.trim();

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'lw-pre-push-'));
  host = join(scratch, 'host');
  env = {
    ...process.env,
    PATH: [join(scratch, 'bin'), process.env.PATH].join(delimiter),
    REMOTE: join(scratch, 'remote.git'),
    GH_LOG: join(scratch, 'gh.log'),
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
  };
  mkdirSync(join(scratch, 'bin'));
  writeFileSync(join(scratch, 'bin/gh'), GH);
  chmodSync(join(scratch, 'bin/gh'), 0o755);

  mkdirSync(join(host, 'src'), { recursive: true });
  mkdirSync(join(host, '.loopwright'));
  cpSync(join(REPO, '.githooks'), join(host, '.githooks'), { recursive: true });
  for (const name of ['scripts', 'package.json']) {
    cpSync(join(REPO, '.loopwright', name), join(host, '.loopwright', name), { recursive: true });
  }
  symlinkSync(join(REPO, '.loopwright/node_modules'), join(host, '.loopwright/node_modules'));
  const defaults = JSON.parse(readFileSync(join(REPO, '.loopwright/config.default.json'), 'utf8'));
  const collectors = Object.fromEntries(
    ['typecheck', 'lint', 'tests', 'audit', 'duplication'].map((name) => [name, { adapter: 'unconfigured' }]),
  );
  const config = { ...defaults, sources: { roots: ['src'], extensions: ['.mjs'] }, collectors };
  writeFileSync(join(host, '.loopwright/config.json'), JSON.stringify(config, null, 2));
  writeFileSync(join(host, '.gitignore'), '.loopwright/reports/\n.loopwright/node_modules\n');

  spawnSync('git', ['init', '-q', '--bare', env.REMOTE]);
  git('init', '-q', '-b', 'task');
  git('config', 'core.hooksPath', '.githooks');
  git('remote', 'add', 'origin', env.REMOTE);
});

describe('pre-push hook', { timeout: 30_000 }, () => {
  it('gives a pushed commit a green verdict, in a repo with the default config', () => {
    const sha = commit('src/a.mjs', 'export const a = 1;\n');
    const push = git('push', '-q', 'origin', 'task');
    expect(push.status, push.stderr).toBe(0);
    expect(remoteHead()).toBe(sha);
    expect(published()).toHaveLength(1);
    expect(published()[0]).toContain(`statuses/${sha}`);
    expect(published()[0]).toContain('state=success');
  });

  it('gives a commit with a focused test a red verdict', () => {
    const only = '.only'; // assembled: bait for the gate, not a real focused test
    const sha = commit('src/a.test.mjs', `it${only}('x', () => { expect(1).toBe(1); });\n`);
    expect(git('push', '-q', 'origin', 'task').status).toBe(0);
    expect(remoteHead()).toBe(sha);
    expect(published()[0]).toContain('state=failure');
  });

  it('refuses the push when the engine is not installed, instead of passing it', () => {
    rmSync(join(host, '.loopwright/node_modules'));
    commit('src/a.mjs', 'export const a = 1;\n');
    const push = git('push', '-q', 'origin', 'task');
    expect(push.status).not.toBe(0);
    expect(push.stderr).toMatch(/npm ci/);
    expect(remoteHead()).not.toMatch(/^[0-9a-f]{40}$/);
    expect(published()).toEqual([]);
  });

  it('does nothing in a repo whose config has no verdict section', () => {
    const path = join(host, '.loopwright/config.json');
    const { verdict: _verdict, ...older } = JSON.parse(readFileSync(path, 'utf8'));
    writeFileSync(path, JSON.stringify(older, null, 2));
    const sha = commit('src/a.mjs', 'export const a = 1;\n');
    expect(git('push', '-q', 'origin', 'task').status).toBe(0);
    expect(remoteHead()).toBe(sha);
    expect(published()).toEqual([]);
  });
});
