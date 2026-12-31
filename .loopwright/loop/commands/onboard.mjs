/**
 * `loop onboard <subcommand>`: where onboarding stands, and the way to move it.
 * A subcommand is a file of lib/onboard/, picked by its name the way cli.mjs picks
 * a command, so that adding one adds a file. It exports `summary` and
 * `run(argv, ctx)`, which returns `{ code, out }`.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DIR = join(import.meta.dirname, '../lib/onboard');
const EXTENSION = '.mjs';

export const summary = 'Onboarding of this repo: status, start, answer <key>, map, personas, check, refresh <area>, add <path>. Run it with no argument to list them.';

const load = (name) => import(pathToFileURL(join(DIR, `${name}${EXTENSION}`)).href);

const namesIn = () => readdirSync(DIR).filter((file) => file.endsWith(EXTENSION)).map((file) => file.slice(0, -EXTENSION.length)).sort();

/** Loads every subcommand for its summary, so only when the list is shown. */
async function usageText(names) {
  const width = Math.max(...names.map((name) => name.length));
  const lines = await Promise.all(names.map(async (name) => `  ${name.padEnd(width)}  ${(await load(name)).summary}`));
  return ['Usage: node .loopwright/loop/cli.mjs onboard <subcommand>', '', ...lines].join('\n');
}

export async function run([name, ...argv], ctx) {
  const names = namesIn();
  if (name === undefined || name === '--help') return { code: 0, out: await usageText(names) };
  if (!names.includes(name)) return { code: 2, out: `loop onboard: no subcommand "${name}".\n\n${await usageText(names)}` };
  return (await load(name)).run(argv, ctx);
}
