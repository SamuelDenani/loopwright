import { describe, it, expect } from 'vitest';
import { gitExec } from './fake-git.mjs';
import { repoName, bareGhRepo } from '../../tracker/lib/repo.mjs';

const remote = (url, status = 0) => ({ root: '/x', exec: () => ({ status, stdout: `${url}\n`, stderr: '' }) });

describe('repoName', () => {
  it.each([
    'https://github.com/owner/name.git',
    'https://github.com/owner/name',
    'https://user@github.com/owner/name.git/',
    'ssh://git@github.com/owner/name.git',
    'git@github.com:owner/name.git',
    'git@github.com:owner/name',
  ])('reads owner/name from %s', (url) => {
    expect(repoName(remote(url))).toBe('owner/name');
  });

  it.each([['', 0], ['not a url', 0], ['git@host:onlyone', 0], ['https://github.com/o/r', 128], ['https://x/a b/c', 0]])(
    'refuses %j (status %i) with code 2 and what to do',
    (url, status) => {
      const error = (() => { try { repoName(remote(url, status)); } catch (e) { return e; } })();
      expect([error.code, /git remote add origin/.test(error.message)]).toEqual([2, true]);
    },
  );

  it('asks git in the root of the repository', () => {
    const seen = [];
    repoName({ root: '/repo', exec: (...args) => (seen.push(args), { status: 0, stdout: 'a/b', stderr: '' }) });
    expect(seen).toEqual([['git', ['remote', 'get-url', 'origin'], { cwd: '/repo' }]]);
  });
});

describe('bareGhRepo', () => {
  const two = { upstream: 'https://github.com/u/r', origin: 'https://github.com/o/r' };
  const ask = (git, env = {}) => bareGhRepo({ root: '/x', env, exec: gitExec(git) });

  it('is GH_REPO first, then an explicit gh-resolved, then the base remote, then gh order', () => {
    expect(ask({ remotes: two }, { GH_REPO: 'x/y' })).toBe('x/y');
    expect(ask({ remotes: two, config: { 'remote.origin.gh-resolved': 'x/y' } })).toBe('x/y');
    expect(ask({ remotes: two, config: { 'remote.origin.gh-resolved': 'base' } })).toBe('o/r');
    expect(ask({ remotes: two })).toBe('u/r');
    expect(ask({ remotes: { origin: two.origin, github: 'https://github.com/g/r' } })).toBe('g/r');
    expect(ask({ remotes: { origin: two.origin, zed: 'https://github.com/z/r' } })).toBe('o/r');
  });

  it('is null with no remote', () => {
    expect(ask({ remotes: {} })).toBeNull();
  });
});
