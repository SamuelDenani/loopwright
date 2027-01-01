import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { exec } from '../../tracker/lib/context.mjs';

const node = (code, options) => exec(process.execPath, ['-e', code], options);

describe('exec', () => {
  it('returns what the program printed, and never runs a shell', () => {
    expect(node('process.stdout.write(process.env.WORD)', { env: { WORD: 'hi' } })).toMatchObject({ status: 0, stdout: 'hi', signal: null });
    expect(exec(process.execPath, ['-p', '"$HOME; echo no"'])).toMatchObject({ stdout: '$HOME; echo no\n' });
  });

  it('names the signal that ended the program', () => {
    expect(node('process.kill(process.pid, "SIGTERM")')).toMatchObject({ status: null, signal: 'SIGTERM' });
  });

  it('kills with SIGKILL at the timeout, so a program that ignores SIGTERM cannot hold it', () => {
    const started = Date.now();
    // It would end by itself after 4 seconds, which is what a SIGTERM-only kill would wait for.
    const result = node('process.on("SIGTERM", () => {}); setTimeout(() => process.exit(0), 4000); setInterval(() => {}, 100)', { timeout: 300 });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result).toMatchObject({ status: null, signal: 'SIGKILL' });
    expect(result.error.code).toBe('ETIMEDOUT');
  });

  it('with stdoutToFile gives the program a file, returns all of it, and leaves no file behind', () => {
    const temp = mkdtempSync(join(tmpdir(), 'lw-exec-test-'));
    vi.stubEnv('TMPDIR', temp);
    try {
      const code = 'const fs = require("fs"); process.stderr.write("note"); process.stdout.write(fs.fstatSync(1).isFile() + fs.readFileSync(0, "utf8"))';
      expect(node(code, { stdoutToFile: true, input: 'x'.repeat(200_000) })).toEqual({ status: 0, signal: null, stdout: `true${'x'.repeat(200_000)}`, stderr: 'note', error: undefined });
      expect(node('process.exit(3)', { stdoutToFile: true })).toMatchObject({ status: 3, stdout: '' });
      expect(exec('no-such-program', [], { stdoutToFile: true }).error.code).toBe('ENOENT');
      expect(node('setInterval(() => {}, 100)', { stdoutToFile: true, timeout: 300 })).toMatchObject({ signal: 'SIGKILL', error: { code: 'ETIMEDOUT' } });
      expect(readdirSync(temp)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('with stdoutToFile and no folder to write in, says so as an error of the call', () => {
    vi.stubEnv('TMPDIR', '/no/such/folder');
    try {
      expect(node('1', { stdoutToFile: true })).toMatchObject({ status: null, stdout: '', error: { code: 'ENOENT' } });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
