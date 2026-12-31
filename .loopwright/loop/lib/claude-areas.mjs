/**
 * The list of areas in CLAUDE.md, between its own markers so that a reinstall does not erase it.
 * Everything outside the markers stays byte for byte, line endings included.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeText } from './files.mjs';
import { personaFile } from './persona-files.mjs';
import { REST } from './map.mjs';

const START = '<!-- loopwright:areas:start -->';
const END = '<!-- loopwright:areas:end -->';
const SECTION_END = '<!-- loopwright:end -->';
const TEMPLATE = join(import.meta.dirname, '../templates/areas-section.md');

/** What goes between the markers: a line for each area, then what to do with them. */
export function areasInner({ areas }) {
  const line = ({ id, paths, names }) => `- \`${id}\`: ${id === REST ? 'everything that no other area covers' : paths.join(', ')}. Builder: ${names.builder}, \`${personaFile(id, 'builder')}\``;
  return readFileSync(TEMPLATE, 'utf8').replace('{areas}', areas.map(line).join('\n')).trimEnd();
}

const marks = (lines, marker) => lines.flatMap((line, at) => (line.replace(/\r$/, '') === marker ? [at] : []));

/** `{ text }` with the block put in or replaced, or `{ error }` when the markers are not one start and one end, in that order. */
export function placeBlock(text, inner) {
  const lines = text.split('\n');
  const [starts, ends] = [marks(lines, START), marks(lines, END)];
  if (starts.length + ends.length === 0) return { text: insert(lines, inner) };
  if (starts.length !== 1 || ends.length !== 1 || starts[0] > ends[0]) {
    return { error: `CLAUDE.md has ${starts.length} ${START} and ${ends.length} ${END}; there has to be one of each, the start first. Fix the file by hand: nothing was changed.` };
  }
  const cr = lines[starts[0]].endsWith('\r') ? '\r' : '';
  return { text: [...lines.slice(0, starts[0] + 1), ...inner.split('\n').map((one) => `${one}${cr}`), ...lines.slice(ends[0])].join('\n') };
}

function insert(lines, inner) {
  const after = marks(lines, SECTION_END).at(-1) ?? (lines.at(-1) === '' ? lines.length - 2 : lines.length - 1);
  const cr = lines[after]?.endsWith('\r') ? '\r' : '';
  const block = [START, ...inner.split('\n'), END].map((one) => `${one}${cr}`);
  const items = after < 0 ? block : [cr, ...block];
  return [...lines.slice(0, after + 1), ...items, ...lines.slice(after + 1)].join('\n').replace(/(?<!\n)$/, '\n');
}

const claudePath = (root) => join(root, 'CLAUDE.md');
const readClaude = (root) => (existsSync(claudePath(root)) ? readFileSync(claudePath(root), 'utf8') : '');

/** The reason that the markers in CLAUDE.md would be refused, or null: asked before anything else is written. */
export const claudeProblem = (root) => placeBlock(readClaude(root), '').error ?? null;

/** Writes the list of `map` into CLAUDE.md. Returns `{ error }` when the markers are wrong. */
export function writeAreas(root, map) {
  const placed = placeBlock(readClaude(root), areasInner(map));
  if (!placed.error) writeText(claudePath(root), placed.text);
  return placed;
}
