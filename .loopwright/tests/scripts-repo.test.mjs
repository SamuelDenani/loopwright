import { describe, it, expect } from 'vitest';
import { parseRepo, repoOf } from '../scripts/lib/repo.mjs';

describe('parseRepo', () => {
  it.each([
    'https://github.com/owner/name.git',
    'https://github.com/owner/name',
    'https://user@github.com/owner/name.git/',
    'ssh://git@github.com/owner/name.git',
    'git@github.com:owner/name.git',
    'git@github.com:owner/name',
  ])('reads owner/name from %s', (url) => {
    expect(parseRepo(url)).toBe('owner/name');
  });

  it.each(['', 'not a url', 'git@host:onlyone', 'https://x/a b/c'])('gives null for %j', (url) => {
    expect(parseRepo(url)).toBeNull();
  });
});

describe('repoOf', () => {
  it('asks git for the url of the remote and parses it', () => {
    const seen = [];
    const exec = (...args) => (seen.push(args), { status: 0, stdout: 'git@github.com:o/r.git\n' });
    expect(repoOf(exec, 'upstream')).toBe('o/r');
    expect(seen).toEqual([['git', ['remote', 'get-url', 'upstream']]]);
  });

  it('parses the remote itself when it is a url git does not know', () => {
    const exec = () => ({ status: 128, stdout: '' });
    expect(repoOf(exec, 'https://github.com/o/r.git')).toBe('o/r');
  });

  it.each([['origin'], ['a/b']])('gives null when git fails and %j is no url', (remote) => {
    expect(repoOf(() => ({ status: 128, stdout: '' }), remote)).toBeNull();
  });
});
