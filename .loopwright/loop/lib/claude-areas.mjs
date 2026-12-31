/**
 * The list of areas in CLAUDE.md, between its own markers so that a reinstall does not erase it.
 * Everything outside the markers stays byte for byte, line endings included.
 */
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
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
  const cr = text.includes('\r\n') ? '\r' : '';
  return { text: [...lines.slice(0, starts[0] + 1), ...inner.split('\n').map((one) => `${one}${cr}`), ...lines.slice(ends[0])].join('\n') };
}

function insert(lines, inner) {
  const cr = lines.some((line) => line.endsWith('\r')) ? '\r' : '';
  const after = marks(lines, SECTION_END).at(-1) ?? (lines.at(-1) === '' ? lines.length - 2 : lines.length - 1);
  const block = [START, ...inner.split('\n'), END].map((one) => `${one}${cr}`);
  const items = after < 0 ? block : [cr, ...block];
  const head = lines.slice(0, after + 1);
  // A last line with no newline is the one that we end, in the file's own way.
  if (cr && after === lines.length - 1) head[after] = head[after].replace(/\r?$/, '\r');
  return [...head, ...items, ...lines.slice(after + 1)].join('\n').replace(/(?<!\n)$/, '\n');
}

const strictUtf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** `{ path, text }`: the file that CLAUDE.md is, following a link that stays in the repo, and what it says. Or `{ error }`. */
function locate(root) {
  const link = join(root, 'CLAUDE.md');
  let path = link;
  try {
    if (lstatSync(link).isSymbolicLink()) path = realpathSync(link);
  } catch (error) {
    // No CLAUDE.md yet is fine. A link with nothing at its end is not.
    return isLink(link) ? { error: `CLAUDE.md is a link that leads nowhere (${error.code}). Fix it by hand: nothing was changed.` } : { path, text: '' };
  }
  if (path !== link && relative(realpathSync(root), path).split('/')[0] === '..') return { error: 'CLAUDE.md is a link to a file outside the repo, and the list is not written there. Nothing was changed.' };
  try {
    return { path, text: strictUtf8.decode(readFileSync(path)) };
  } catch (error) {
    return { error: `CLAUDE.md is not valid UTF-8 (${error.code ?? error.message}), so it is left as it is. Nothing was changed.` };
  }
}

function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** The reason that CLAUDE.md would be refused, or null: asked before anything else is written. */
export function claudeProblem(root) {
  const found = locate(root);
  return found.error ?? placeBlock(found.text, '').error ?? null;
}

/** Writes the list of `map` into CLAUDE.md, or into the file that it links to. Returns `{ error }` when it cannot. */
export function writeAreas(root, map) {
  const found = locate(root);
  if (found.error) return found;
  const placed = placeBlock(found.text, areasInner(map));
  if (!placed.error) writeText(found.path, placed.text);
  return placed;
}

/** A note for `status`: the list of areas is missing from CLAUDE.md or out of date, or null. */
export function areasNote(root, map) {
  const found = locate(root);
  const placed = found.error ? found : placeBlock(found.text, areasInner(map));
  if (placed.error) return `The list of areas cannot be written in CLAUDE.md: ${placed.error}`;
  if (placed.text === found.text) return null;
  const how = found.text.includes(START) ? 'out of date' : 'not in CLAUDE.md';
  return `The list of areas is ${how}: run loop onboard check to write it again.`;
}
