import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createWhole } from '../../tracker/lib/whole-file.mjs';
import { cleanup, makeCtx } from './ctx.mjs';

afterEach(cleanup);

describe('a file that is born whole', () => {
  it('appears with its text, readable by its owner alone, and leaves no other file behind', () => {
    const { home } = makeCtx();
    const path = join(home, 'a', 'lock');
    mkdirSync(join(home, 'a'));
    expect(createWhole(path, '123\n')).toBe(true);
    expect([readFileSync(path, 'utf8'), statSync(path).mode & 0o777, readdirSync(join(home, 'a'))]).toEqual(['123\n', 0o600, ['lock']]);
  });

  it('does not overwrite: a second one answers false and the first stays', () => {
    const { home } = makeCtx();
    const path = join(home, 'lock');
    createWhole(path, 'first\n');
    expect([createWhole(path, 'second\n'), readFileSync(path, 'utf8'), readdirSync(home).filter((name) => name.startsWith('lock'))]).toEqual([false, 'first\n', ['lock']]);
  });

  it('with a write that fails leaves nothing at the path, never an empty file', () => {
    const { home } = makeCtx();
    const dir = join(home, 'closed');
    mkdirSync(dir);
    chmodSync(dir, 0o500);
    try {
      expect(() => createWhole(join(dir, 'lock'), '1\n')).toThrow(/EACCES/);
      expect(existsSync(join(dir, 'lock'))).toBe(false);
    } finally {
      chmodSync(dir, 0o700);
    }
  });

  it('with a write that fails half way takes its temporary file away again', () => {
    const { home } = makeCtx();
    const url = new URL('../../tracker/lib/whole-file.mjs', import.meta.url).href;
    // ulimit -f 0: the file can be made but nothing can be written to it.
    const script = `process.on('SIGXFSZ', () => {}); const { createWhole } = await import(${JSON.stringify(url)}); try { createWhole(process.argv[1] + '/lock', 'x'.repeat(100)); } catch (error) { console.log(error.code); }`;
    execFileSync('sh', ['-c', 'ulimit -f 0; exec "$0" "$@"', process.execPath, '--input-type=module', '-e', script, home], { env: { PATH: process.env.PATH } });
    expect(readdirSync(home)).toEqual([]);
  });
});
