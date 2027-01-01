import { describe, it, expect } from 'vitest';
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
});
