// tracker <command>: where RFCs and tasks live. A command is commands/<name>.mjs exporting `summary` and `run(argv, ctx)`.
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TrackerError } from './lib/errors.mjs';
import { realContext } from './lib/context.mjs';

const load = (dir, name) => import(pathToFileURL(join(dir, `${name}.mjs`)).href);

async function listing(dir) {
  const names = readdirSync(dir).filter((file) => file.endsWith('.mjs')).map((file) => file.slice(0, -4)).sort();
  const width = Math.max(...names.map((name) => name.length));
  const lines = await Promise.all(names.map(async (name) => `  ${name.padEnd(width)}  ${(await load(dir, name)).summary}`));
  return ['Usage: tracker <command> [options]', '', 'Commands:', ...lines].join('\n');
}

export async function main(argv, ctx, { commandsDir = join(import.meta.dirname, 'commands') } = {}) {
  const [name, ...rest] = argv;
  try {
    if (name === undefined) return { code: 0, out: await listing(commandsDir) };
    // The name decides which file is loaded, so it can never be a path.
    if (!/^[a-z][a-z-]*$/.test(name) || !existsSync(join(commandsDir, `${name}.mjs`))) {
      return { code: 2, out: `unknown command "${name}"\n\n${await listing(commandsDir)}` };
    }
    return await (await load(commandsDir, name)).run(rest, ctx);
  } catch (error) {
    return { code: error instanceof TrackerError ? error.code : 2, out: error.message };
  }
}

// Real paths on both sides: a symlinked temp folder on macOS breaks the plain comparison.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const { code, out } = await main(process.argv.slice(2), realContext());
  (code === 0 ? process.stdout : process.stderr).write(`${out}\n`);
  process.exitCode = code;
}
