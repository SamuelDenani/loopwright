import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runLoop } from '../../loop/cli.mjs';
import { summary as commandsSummary } from '../../loop/commands/commands.mjs';
import { callLoop } from './support.mjs';

const CLI = resolve(import.meta.dirname, '../../loop/cli.mjs');
const LIST = /^ {2}commands +\S.*\n(?: {2}.*\n)* {2}shortcuts +\S.*$/m;

describe('loop', () => {
  it('lists the commands, one line each, when it gets none', async () => {
    const result = await callLoop([], { root: '/nonexistent' });
    expect(result.code).toBe(0);
    expect(result.out).toMatch(LIST);
    expect(result.out).toContain(`  commands   ${commandsSummary}`);
  });

  it('exits 2 for a command that does not exist, and lists the ones that do', () => {
    const { status, stdout } = spawnSync(process.execPath, [CLI, 'nope'], { encoding: 'utf8' });
    expect(status).toBe(2);
    expect(stdout).toMatch(/no command "nope"/);
    expect(stdout).toMatch(LIST);
  });

  it('does not take a path for a command', async () => {
    const result = await callLoop(['../lib/files'], { root: '/nonexistent' });
    expect(result.code).toBe(2);
    expect(result.out).toMatch(/no command "\.\.\/lib\/files"/);
  });
});

describe('a command file', () => {
  function folderWith(name, source) {
    const dir = mkdtempSync(join(tmpdir(), 'lw-commands-'));
    writeFileSync(join(dir, `${name}.mjs`), source);
    return dir;
  }

  it('is a command because of its name, and gets the rest of the line and the ctx', async () => {
    const dir = folderWith('greet', 'export const summary = "Say hello.";\nexport const run = async ([name], { root }) => ({ code: 1, out: `${name} in ${root}` });\n');
    expect(await runLoop(['greet', 'Vera'], { root: '/shop' }, dir)).toEqual({ code: 1, out: 'Vera in /shop' });
  });

  it('that throws could not run, which is 2 and not a refusal', async () => {
    const dir = folderWith('broken', 'export const summary = "Break.";\nexport function run() { throw new Error("no such file"); }\n');
    expect(await runLoop(['broken'], {}, dir)).toEqual({ code: 2, out: 'loop broken could not run: no such file' });
  });

  it('that needs a package nobody installed says how to install it', async () => {
    const dir = folderWith('needs', 'import "lw-no-such-package";\nexport const summary = "Needs one.";\nexport const run = () => ({ code: 0, out: "" });\n');
    const { code, out } = await runLoop(['needs'], {}, dir);
    expect(code).toBe(2);
    expect(out).toMatch(/^loop needs could not run: .*lw-no-such-package/);
    expect(out).toContain('npm ci --prefix .loopwright');
  });

  it('that needs a file of ours which is gone does not blame the install', async () => {
    const dir = folderWith('lost', 'import "./gone.mjs";\nexport const summary = "Lost.";\nexport const run = () => ({ code: 0, out: "" });\n');
    const { code, out } = await runLoop(['lost'], {}, dir);
    expect(code).toBe(2);
    expect(out).not.toContain('npm ci');
  });

  it('that does not load is named in the list, which is still printed', async () => {
    const dir = folderWith('greet', 'export const summary = "Say hello.";\nexport const run = () => ({ code: 0, out: "" });\n');
    writeFileSync(join(dir, 'broken.mjs'), 'export const summary = ;\n');
    for (const argv of [[], ['--help'], ['nope']]) {
      const { code, out } = await runLoop(argv, {}, dir);
      expect(code).toBe(argv[0] === 'nope' ? 2 : 0);
      expect(out).toContain('  greet   Say hello.');
      expect(out).toMatch(/^ {2}broken {2}does not load: .+$/m);
    }
  });
});

describe('a command whose run gives no result', () => {
  it.each([['nothing', 'undefined'], ['a string', '"done"'], ['a result with no code', '{ out: "x" }'], ['a result with no out', '{ code: 0 }']])(
    'which is %s, could not run: 2 and not a refusal',
    async (_, value) => {
      const dir = mkdtempSync(join(tmpdir(), 'lw-commands-'));
      writeFileSync(join(dir, 'vague.mjs'), `export const summary = "Vague.";\nexport const run = () => ${value};\n`);
      expect(await runLoop(['vague'], {}, dir)).toEqual({ code: 2, out: 'loop vague could not run: it returned no { code, out }' });
    },
  );
});
