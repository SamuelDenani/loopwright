#!/usr/bin/env node
/**
 * The loop's CLI: small facts and records for whoever directs the work, so
 * that nobody has to remember them. It measures nothing and moves no verdict.
 *
 * `loop <command>` runs commands/<command>.mjs. The file name is the only
 * registration. A command exports `summary`, one line for the list, and
 * `run(argv, ctx)`, which returns `{ code, out }`. `ctx` is everything it may
 * know about the outside: `root` (the repo), `home`, `env` (the environment
 * variables), `now` (a Date), `stdin()` (all of it, as text),
 * `exec(file, args, { input, cwd, timeout, env })`, which runs a program with no
 * shell and returns `{ status, stdout, stderr, error }`, and, for a command that
 * runs long, `log(line)`, which says something while it runs. A command with no
 * `log` puts it in `out`.
 *
 * Exit codes are the gate's: 0 fine, 1 refused, 2 could not run.
 *
 * Usage: node .loopwright/loop/cli.mjs <command> [arguments]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isMain } from '../scripts/lib/is-main.mjs';
import { HOST_ROOT } from '../scripts/lib/paths.mjs';
import { exec } from '../tracker/lib/context.mjs';

const COMMANDS_DIR = join(import.meta.dirname, 'commands');
const EXTENSION = '.mjs';

const MISSING_PACKAGE = /^Cannot find package '/;
const INSTALL = 'npm ci --prefix .loopwright';

/** A bare package that is not installed has a fix, and a file of ours that is gone does not. */
const failure = (name, error) => {
  const fix = error.code === 'ERR_MODULE_NOT_FOUND' && MISSING_PACKAGE.test(error.message) ? `\nA package is missing. Run: ${INSTALL}` : '';
  return `loop ${name} could not run: ${error.message}${fix}`;
};

const load = (dir, name) => import(pathToFileURL(join(dir, `${name}${EXTENSION}`)).href);

async function commandList(dir, names) {
  const width = Math.max(...names.map((name) => name.length));
  // A file that does not load is named in the list: one bad command must not hide the others.
  const summaries = await Promise.all(names.map((name) => load(dir, name).then(
    (command) => command.summary,
    (error) => `does not load: ${error.message.split('\n')[0]}`,
  )));
  const lines = names.map((name, index) => `  ${name.padEnd(width)}  ${summaries[index]}`);
  return ['Usage: node .loopwright/loop/cli.mjs <command>', '', ...lines].join('\n');
}

export async function runLoop([name, ...argv], ctx, dir = COMMANDS_DIR) {
  const names = readdirSync(dir)
    .filter((file) => file.endsWith(EXTENSION))
    .map((file) => file.slice(0, -EXTENSION.length))
    .sort();
  if (name === undefined || name === '--help') return { code: 0, out: await commandList(dir, names) };
  // Looked up in the list, so that a path is never taken for a command.
  if (!names.includes(name)) return { code: 2, out: `loop: no command "${name}".\n\n${await commandList(dir, names)}` };
  try {
    const command = await load(dir, name);
    const result = await command.run(argv, ctx);
    if (!Number.isInteger(result?.code) || typeof result.out !== 'string') throw new Error('it returned no { code, out }');
    return result;
  } catch (error) {
    return { code: 2, out: failure(name, error) };
  }
}

if (isMain(import.meta.url)) {
  const stdin = () => readFileSync(0, 'utf8');
  const { code, out } = await runLoop(process.argv.slice(2), { root: HOST_ROOT, home: homedir(), env: process.env, now: new Date(), stdin, exec, log: (line) => console.error(line) });
  console.log(out);
  process.exitCode = code;
}
