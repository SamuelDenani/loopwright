import { describe, it, expect, afterEach } from 'vitest';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { main } from '../../tracker/cli.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';
import { realContext } from '../../tracker/lib/context.mjs';
import { makeCtx, cleanup } from './ctx.mjs';

const TRACKER_DIR = join(import.meta.dirname, '..', '..', 'tracker');
const ERRORS_URL = pathToFileURL(join(TRACKER_DIR, 'lib', 'errors.mjs')).href;

describe('main', () => {
  afterEach(cleanup);

  it('lists the commands with their summaries when there is no command', async () => {
    const { code, out } = await main([], makeCtx());
    expect(code).toBe(0);
    expect(out).toMatch(/which\s+\S/);
  });

  it.each([['nope'], ['../scripts/shell'], ['Which'], ['--help']])('refuses %s with exit 2', async (name) => {
    const { code, out } = await main([name], makeCtx());
    expect(code).toBe(2);
    expect(out).toContain('which');
  });

  it('turns a failing command into exit 2 with its message, or into the exit code it carries', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tracker-cmds-'));
    writeFileSync(join(dir, 'boom.mjs'), "export const summary = 'x';\nexport const run = () => { throw new Error('it broke'); };\n");
    writeFileSync(join(dir, 'carried.mjs'), `import { TrackerError } from '${ERRORS_URL}';\nexport const summary = 'x';\nexport const run = async () => { throw new TrackerError('refused', 1); };\n`);
    expect(await main(['boom'], makeCtx(), { commandsDir: dir })).toEqual({ code: 2, out: 'it broke' });
    expect(await main(['carried'], makeCtx(), { commandsDir: dir })).toEqual({ code: 1, out: 'refused' });
  });
});

describe('TrackerError', () => {
  it('carries an exit code, 2 by default', () => {
    expect(new TrackerError('x').code).toBe(2);
    expect(new TrackerError('x', 3).code).toBe(3);
  });
});

describe('the real context', () => {
  it('exec runs a file without a shell and reports status, output and a missing binary', () => {
    const ctx = realContext();
    const ok = ctx.exec(process.execPath, ['-e', 'process.stdout.write(require("fs").readFileSync(0, "utf8"))'], { input: 'hi' });
    expect(ok).toMatchObject({ status: 0, stdout: 'hi' });
    expect(ctx.exec('definitely-not-a-binary-xyz', []).error).toBeDefined();
    expect(typeof ctx.fetch).toBe('function');
    expect(ctx.now()).toBeInstanceOf(Date);
  });
});

describe('the process entry', () => {
  it('runs through a symlinked folder, as a temp folder on macOS is', () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'tracker-entry-')));
    const home = join(base, 'home');
    mkdirSync(home);
    symlinkSync(TRACKER_DIR, join(base, 'link'));
    const env = { ...process.env, HOME: home };
    delete env.AGENTISTICS_DIR;
    const run = (...args) => spawnSync(process.execPath, [join(base, 'link', 'cli.mjs'), ...args], { env, encoding: 'utf8' });
    expect(run('which').stdout).toMatch(/^tracker: github \(base default\)/);
    const bad = run('nope');
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('which');
  });
});
