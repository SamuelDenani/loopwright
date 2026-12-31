/** Reading and writing the loop's own files. A file that is not there reads as null; a broken one throws, with its path. */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parse, stringify } from 'yaml';

function readWith(parser, path) {
  if (!existsSync(path)) return null;
  try {
    return parser(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`${path}: ${error.message}`, { cause: error });
  }
}

export const readJson = (path) => readWith(JSON.parse, path);
export const readYaml = (path) => readWith((text) => parse(text), path);

/** Written beside the target and renamed onto it, so nobody ever reads half a file. */
export function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const partial = `${path}.${process.pid}.tmp`;
  writeFileSync(partial, text);
  try {
    renameSync(partial, path);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
}

export const writeJson = (path, value) => writeText(path, `${JSON.stringify(value, null, 2)}\n`);
// Unwrapped, so that changing one sentence is one line of diff.
export const writeYaml = (path, value) => writeText(path, stringify(value, { lineWidth: 0 }));
