/** What .githooks/pre-commit says when it refuses a staged shortcut: only what is true of the quality gate. */
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const HOOK = resolve(import.meta.dirname, '../../.githooks/pre-commit');

// Bait, assembled from parts: written out whole it would trip the scanner of this very repo.
const cast = ['value', 'as', 'any'].join(' ');
const ignore = ['@ts', 'ignore'].join('-');
const focus = `it${'.only'}('x', () => {});`;

function refused(line) {
  const dir = mkdtempSync(join(tmpdir(), 'lw-hook-'));
  const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(dir, 'a.ts'), `${line}\n`);
  git('add', 'a.ts');
  return spawnSync('bash', [HOOK], { cwd: dir, encoding: 'utf8' });
}

describe('the pre-commit hook, for a shortcut that it refuses', () => {
  it('says that the gate blocks a focused test in CI, and that the hook matches any such call', () => {
    const { status, stderr } = refused(focus);
    expect(status).toBe(1);
    expect(stderr).toContain("a focused test (.only) — the quality gate blocks this in CI when it is a test's: the hook matches any call of that name.");
  });

  it('refuses a call of that name that is not a test, and says that the gate counts only a test\'s', () => {
    const { status, stderr } = refused(`rows${'.skip'}(2);`);
    expect(status).toBe(1);
    expect(stderr).toContain("a skipped test (.skip) — the quality gate blocks this in CI when it is a test's: the hook matches any call of that name.");
  });

  it('still says that the gate blocks a ts-ignore, which it measures wherever it is written', () => {
    const { stderr } = refused(`// ${ignore}`);
    expect(stderr).toContain(`${ignore} — the quality gate blocks this in CI.`);
  });

  it('refuses a cast to any too, and does not say that the gate blocks it: the gate does not measure it', () => {
    const { status, stderr } = refused(`const x = ${cast};`);
    expect(status).toBe(1);
    expect(stderr).toContain('an "as any" cast — the quality gate does not measure this, but it silences the type checker as a ts-ignore does.');
    expect(stderr).not.toContain('blocks this in CI');
  });
});
