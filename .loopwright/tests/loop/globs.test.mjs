import { describe, it, expect } from 'vitest';
import { matches, normalise, overlaps } from '../../loop/lib/globs.mjs';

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
    ['src/a/**', 'src/a', false],
    ['src/a/**', 'tests/a/**', false],
    // Judged as one folder, because a case-insensitive disk would make it one.
    ['src/Auth/**', 'src/auth/x.ts', true],
    ['src/caf\u00e9/**', 'src/cafe\u0301/x.ts', true],
  ];

  it.each(pairs)('%s with %s is %s', (a, b, expected) => {
    expect(overlaps(a, b)).toBe(expected);
    expect(overlaps(b, a)).toBe(expected);
  });

  it('refuses a form it does not know, instead of guessing', () => {
    expect(() => overlaps('src/*.ts', 'src/a.ts')).toThrow(/only/);
  });
});
