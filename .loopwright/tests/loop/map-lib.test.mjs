import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ownerOf, readMap } from '../../loop/lib/map.mjs';
import { callLoop, makeRepo } from './support.mjs';

let root;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'lw-map-'));
  mkdirSync(join(root, '.loopwright'));
});
const mapWith = (text) => writeFileSync(join(root, '.loopwright/map.yml'), text);

describe('readMap', () => {
  it('is null before there is a map, and reads a good one', () => {
    expect(readMap(root)).toBeNull();
    mapWith('version: 1\ncommands: { test: go test ./... }\nshortcuts: { measured: false, acts: { skippedTests: ["t.Skip("] } }\nareas:\n  - { id: a, paths: [a/**] }\n');
    expect(readMap(root).commands).toEqual({ test: 'go test ./...' });
  });

  it.each([
    ['commands: [go test]', /commands/],
    ['commands: { test: [go] }', /commands\.test/],
    ['shortcuts: skip', /shortcuts/],
    ['shortcuts: { acts: { skippedTests: "t.Skip(" } }', /shortcuts\.acts\.skippedTests/],
    ['shortcuts: { acts: [a] }', /shortcuts\.acts/],
    ['areas: { id: a }', /areas/],
    ['areas: [{ id: a, paths: a/** }]', /areas\[0\]\.paths/],
    ['areas: [{ id: a, paths: [a/**] }, { id: a, paths: [b/**] }]', /areas\[1\]\.id.*"a".*twice/],
    ['- just a list', /map\.yml/],
  ])('throws with the file and the key for %s', (text, key) => {
    mapWith(text);
    expect(() => readMap(root)).toThrow(join(root, '.loopwright/map.yml'));
    expect(() => readMap(root)).toThrow(key);
  });
});

describe('ownerOf', () => {
  const map = { areas: [{ id: 'checkout', paths: ['src/checkout/**', 'tests/checkout/**'] }, { id: 'docs', paths: ['README.md'] }, { id: 'rest', paths: [] }] };

  it.each([
    ['src/checkout/place.ts', 'checkout'],
    ['tests/checkout/place.test.ts', 'checkout'],
    ['README.md', 'docs'],
    ['.github/workflows/ci.yml', 'rest'],
    ['src/checkoutx/a.ts', 'rest'],
  ])('%s belongs to %s', (file, owner) => {
    expect(ownerOf(map, file)).toBe(owner);
  });

  it('gives the area that covers the whole repo', () => {
    expect(ownerOf({ areas: [{ id: 'main', paths: ['**'] }] }, 'any/file.go')).toBe('main');
  });
});

describe('a map that is wrong, read by the commands that print it', () => {
  it.each([
    ['commands', 'commands: { test: [go] }', /commands\.test/],
    ['shortcuts', 'shortcuts: { acts: { skippedTests: "t.Skip(" } }', /shortcuts\.acts\.skippedTests/],
  ])('makes loop %s exit 2, naming the key, and not print nonsense', async (name, text, key) => {
    const repo = makeRepo({ '.loopwright/map.yml': text });
    const result = await callLoop([name], { root: repo });
    expect(result.code).toBe(2);
    expect(result.out).toMatch(key);
    expect(result.out).toContain('map.yml');
  });
});

describe('ownerOf, when areas overlap in a map that was edited by hand', () => {
  it('gives the nearest path, as the survey does, whatever the order', () => {
    const map = { areas: [{ id: 'wide', paths: ['src/**'] }, { id: 'narrow', paths: ['src/checkout/**'] }, { id: 'one', paths: ['src/checkout/place.ts'] }] };
    expect(ownerOf(map, 'src/checkout/a.ts')).toBe('narrow');
    expect(ownerOf(map, 'src/checkout/place.ts')).toBe('one');
    expect(ownerOf(map, 'src/other.ts')).toBe('wide');
  });
});
