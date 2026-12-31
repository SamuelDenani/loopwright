/**
 * A script that is called through a symlink (macOS /tmp and /var are one) has
 * to run all the same: a silent no-op would pass for success.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isMain } from '../scripts/lib/is-main.mjs';

const ENGINE = resolve(import.meta.dirname, '..');
let linked;

beforeAll(() => {
  linked = join(mkdtempSync(join(tmpdir(), 'lw-link-')), 'engine');
  symlinkSync(ENGINE, linked);
});

const run = (script, ...args) => spawnSync(process.execPath, [join(linked, script), ...args], { encoding: 'utf8' });

describe('a script called through a symlink', () => {
  it('runs the loop CLI: an unknown command lists the others and exits 2', () => {
    const { status, stdout } = run('loop/cli.mjs', 'nope');
    expect(status).toBe(2);
    expect(stdout).toMatch(/no command "nope"/);
  });

  it('runs an engine script', () => {
    const { status, stderr } = run('scripts/detect-stack.mjs');
    expect(status).toBe(2);
    expect(stderr).toMatch(/refusing to overwrite/);
  });
});

describe('isMain', () => {
  const here = import.meta.url;
  const withArgv = (value) => {
    const saved = process.argv[1];
    process.argv[1] = value;
    try { return isMain(here); } finally { process.argv[1] = saved; }
  };

  it('is false when there is no script, or it is not a file', () => {
    expect(withArgv(undefined)).toBe(false);
    expect(withArgv('nope')).toBe(false);
  });

  it('is true for the script itself, and false for another one', () => {
    expect(withArgv(resolve(import.meta.dirname, 'is-main.test.mjs'))).toBe(true);
    expect(withArgv(resolve(import.meta.dirname, 'shell.test.mjs'))).toBe(false);
  });
});
