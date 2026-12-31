import { describe, it, expect } from 'vitest';
import { contains, covers, matches, normalise, overlaps, ownerIndex, spells } from '../../loop/lib/globs.mjs';

describe('normalise', () => {
  it.each([
    ['./src//a/**', 'src/a/**'],
    ['src/a/./b.ts', 'src/a/b.ts'],
    ['src/a/../b.ts', 'src/b.ts'],
    ['./**', '**'],
    ['**', '**'],
    ['src/cafe\u0301/**', 'src/caf\u00e9/**'],
    ['src/with space/[id]/page.tsx', 'src/with space/[id]/page.tsx'],
  ])('writes %s as %s', (input, expected) => {
    expect(normalise(input)).toBe(expected);
  });

  it.each([
    ['', /empty/],
    ['/etc/passwd', /absolute/],
    ['C:/repo/a.ts', /absolute/],
    ['../a.ts', /leaves the repo/],
    ['src/../../a.ts', /leaves the repo/],
    ['src/*.ts', /only `dir\/\*\*` or one file/],
    ['src/**/x.ts', /only `dir\/\*\*` or one file/],
    ['**/x.ts', /only `dir\/\*\*` or one file/],
    ['src/a?', /only `dir\/\*\*` or one file/],
    ['src/{a,b}/**', /only `dir\/\*\*` or one file/],
    ['!src/**', /only `dir\/\*\*` or one file/],
    ['src/', /write the folder as `src\/\*\*`/],
    ['src\\a\\b.ts', /backslash/],
    ['src/..', /leaves the repo|only/],
  ])('refuses %j', (input, message) => {
    expect(() => normalise(input)).toThrow(message);
  });
});

describe('matches', () => {
  it.each([
    ['src/a/**', 'src/a/x.ts', true],
    ['src/a/**', 'src/a/b/c/x.ts', true],
    ['src/a/**', 'src/ab/x.ts', false],
    ['src/a/**', 'src/a', false],
    ['src/a/x.ts', 'src/a/x.ts', true],
    ['src/a/x.ts', 'src/a/x.tsx', false],
    ['**', 'anything/at/all.go', true],
    ['src/caf\u00e9 \u00fcn/**', 'src/cafe\u0301 \u00fcn/a.ts', true],
  ])('%s against %s is %s', (glob, file, expected) => {
    expect(matches(glob, file)).toBe(expected);
  });
});

describe('overlaps', () => {
  const pairs = [
    ['src/a/**', 'src/ab/**', false],
    ['src/a/**', 'src/a/x.ts', true],
    ['src/a/**', 'src/ab/x.ts', false],
    ['src/a/**', 'src/a/b/**', true],
    ['src/a/b/**', 'src/a/**', true],
    ['src/a/**', 'src/a/**', true],
    ['**', 'src/x.ts', true],
    ['**', 'src/**', true],
    ['**', '**', true],
    ['src/a.ts', 'src/a.ts', true],
    ['src/a.ts', 'src/b.ts', false],
    // A path without `/**` may name a folder, so it meets what is inside it, whatever the form of the other.
    ['src/a/**', 'src/a', true],
    ['src/a', 'src/a/x.ts', true],
    ['src/a', 'src/a/b', true],
    ['src/a', 'src/ab', false],
    ['src/Catalog', 'src/catalog/**', true],
    ['src/a/**', 'tests/a/**', false],
    // Judged as one folder, because a case-insensitive disk would make it one.
    ['src/Auth/**', 'src/auth/x.ts', true],
    ['src/caf\u00e9/**', 'src/cafe\u0301/x.ts', true],
    // Letters whose lower case differs from the lower case of their capital.
    ['src/\u017f/**', 'src/s/x.ts', true],
    ['src/\u03c2/**', 'src/\u03c3/x.ts', true],
    ['src/\u00b5/**', 'src/\u03bc/x.ts', true],
  ];

  it.each(pairs)('%s with %s is %s', (a, b, expected) => {
    expect(overlaps(a, b)).toBe(expected);
    expect(overlaps(b, a)).toBe(expected);
  });

  it('refuses a form it does not know, instead of guessing', () => {
    expect(() => overlaps('src/*.ts', 'src/a.ts')).toThrow(/only/);
  });
});

describe('spells', () => {
  it.each([
    ['src/app', true],
    ['src/[id]', true],
    ['templates/{{name}}', false],
    ['a/b?', false],
    ['a/*', false],
    ['!a', false],
  ])('says whether the folder %s can be written as an area', (folder, expected) => {
    expect(spells(`${folder}/**`)).toBe(expected);
  });

  it('says no to a path that normalise refuses, and yes to the whole repo', () => {
    expect(spells('../a/**')).toBe(false);
    expect(spells('**')).toBe(true);
  });
});

describe('ownerIndex', () => {
  const ownerOf = ownerIndex([
    ['auth', ['src/auth/**', 'tests/auth/**', 'tests/login.test.ts']],
    ['ui', ['src/ui/**']],
  ]);

  it.each([
    ['src/auth/a/b.ts', 'auth'],
    ['tests/auth/x.test.ts', 'auth'],
    ['tests/login.test.ts', 'auth'],
    ['src/ui/x.ts', 'ui'],
    ['src/uix/x.ts', undefined],
    ['src/auth', undefined],
    ['tests/login.test.tsx', undefined],
    ['src/caf\u00e9/x.ts', undefined],
  ])('says who owns %s', (file, owner) => {
    expect(ownerOf(file)).toBe(owner);
  });

  it('gives the whole repo to its owner, and a nearer folder to its own', () => {
    const owners = ownerIndex([['all', ['**']], ['ui', ['src/ui/**']]]);
    expect([owners('README.md'), owners('src/ui/a.ts')]).toEqual(['all', 'ui']);
  });

  it('finds a file in a folder named with an accent whatever its Unicode form', () => {
    const owners = ownerIndex([['cafe', ['src/caf\u00e9/**']]]);
    expect(owners('src/cafe\u0301/a.ts')).toBe('cafe');
  });
});

describe('covers: a path and a file name that may hold characters a path cannot', () => {
  it.each([
    ['src/a/**', 'src/a/x.ts', true],
    ['src/a', 'src/a/x.ts', true],
    ['src/a/x.ts', 'src/a/x.ts', true],
    ['src/a/x.ts', 'src/a/x.tsx', false],
    ['src/a/**', 'src/ab/x.ts', false],
    ['**', 'anything/at/all.ts', true],
    ['src/Catalog/**', 'src/catalog/[id]/*.ts', true],
    ['src/a/**', 'src/a/{x}.ts', true],
    ['src/caf\u00e9/**', 'src/cafe\u0301/x.ts', true],
  ])('%s covers %s: %s', (path, file, expected) => {
    expect(covers(path, file)).toBe(expected);
  });
});

describe('contains: a path inside another', () => {
  it.each([
    ['src/a/**', 'src/a/b/**', true],
    ['src/a/**', 'src/a/**', true],
    ['src/a/b/**', 'src/a/**', false],
    ['src/a', 'src/a/x.ts', true],
    ['src/a/**', 'src/ab/**', false],
    ['**', 'src/a.ts', true],
    ['src/A/**', 'src/a/b.ts', true],
  ])('%s contains %s: %s', (outer, inner, expected) => {
    expect(contains(outer, inner)).toBe(expected);
  });
});
