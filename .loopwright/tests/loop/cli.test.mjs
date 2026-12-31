import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runLoop } from '../../loop/cli.mjs';
import { callLoop } from './support.mjs';

const CLI = resolve(import.meta.dirname, '../../loop/cli.mjs');
const LIST = /^ {2}commands +\S.*\n {2}shortcuts +\S.*$/m;

describe('loop', () => {
  it('lists the commands, one line each, when it gets none', async () => {
    const result = await callLoop([], { root: '/nonexistent' });
    expect(result.code).toBe(0);
    expect(result.out).toMatch(LIST);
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
});
