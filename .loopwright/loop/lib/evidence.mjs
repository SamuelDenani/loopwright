/** Evidence is `path:line`: a tracked file, and a line of it that exists and has something on it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SHAPE = /^(.+):(\d+)$/;

function linesOf(file) {
  const lines = readFileSync(file, 'utf8').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

/** `{ saw }`, the line trimmed as it is in the working tree, or `{ error }` that says what is wrong with it. */
export function checkEvidence(root, tracked, evidence) {
  const found = typeof evidence === 'string' ? SHAPE.exec(evidence) : null;
  if (found === null) return { error: `evidence ${JSON.stringify(evidence)} must be path:line, from the root of the repo` };
  const [, path, number] = found;
  const line = Number(number);
  if (!tracked.has(path)) return { error: `evidence "${evidence}": ${path} is not tracked` };
  let lines;
  try {
    lines = linesOf(join(root, path));
  } catch (error) {
    return { error: `evidence "${evidence}": ${path} cannot be read here (${error.code ?? error.message})` };
  }
  if (line < 1 || line > lines.length) return { error: `evidence "${evidence}": ${path} has no line ${line}, it ends at line ${lines.length}; the line is past the end` };
  const saw = lines[line - 1].trim();
  return saw === '' ? { error: `evidence "${evidence}": line ${line} is blank` } : { saw };
}
