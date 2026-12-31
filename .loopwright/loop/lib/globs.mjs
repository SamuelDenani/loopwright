/**
 * Where an area lives. Only two forms exist: `dir/**` (everything below a
 * folder) and one exact file. `**` alone is the whole repo, which is how a
 * small repo's single area is written. Anything else is refused with a message,
 * so that no later step has to guess what a pattern meant.
 */
import { posix } from 'node:path';

const WHOLE_REPO = '**';
const FORM = 'only `dir/**` or one file is allowed';

function refuse(message) {
  throw new Error(message);
}

/** Unicode composed, `.` and `//` gone, and no way out of the repo. */
function clean(path) {
  const cleaned = posix.normalize(path.normalize('NFC')).replace(/\/$/, '');
  if (cleaned === '..' || cleaned.startsWith('../')) refuse(`${path}: the path leaves the repo`);
  return cleaned === '.' ? '' : cleaned;
}

function checkInput(input) {
  if (typeof input !== 'string' || input === '') refuse('a path cannot be empty');
  if (input.includes('\\')) refuse(`${input}: write the path with / and not a backslash`);
  if (input.startsWith('/') || /^[A-Za-z]:/.test(input)) refuse(`${input}: an absolute path; write it from the root of the repo`);
  if (input.endsWith('/')) refuse(`${input}: write the folder as \`${input}**\``);
}

function parse(input) {
  checkInput(input);
  const tree = input === WHOLE_REPO || input.endsWith(`/${WHOLE_REPO}`);
  const body = tree ? input.slice(0, -WHOLE_REPO.length) : input;
  if (/^!|[*?{}]/.test(body)) refuse(`${input}: ${FORM}`);
  const dir = clean(body);
  if (!tree && dir === '') refuse(`${input}: it names no file; ${FORM}`);
  return { dir, tree };
}

/** The one way to write an area path. Throws, with the reason, on a form that is not allowed. */
export function normalise(input) {
  const { dir, tree } = parse(input);
  if (!tree) return dir;
  return dir === '' ? WHOLE_REPO : `${dir}/${WHOLE_REPO}`;
}

const inside = (path, folder) => folder === '' || path.startsWith(`${folder}/`);

/** Whether a path can be written as an area path at all, so that a caller can leave one out instead of stopping. */
export function spells(path) {
  try {
    parse(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * `file => owner`, for paths that belong to owners: `[[owner, [path, ...]], ...]`.
 * A file is looked up by its folders, nearest first, so that a survey of a
 * large repo is not each file against each path. A file nobody has is undefined.
 */
export function ownerIndex(entries) {
  const trees = new Map();
  const files = new Map();
  for (const [owner, globs] of entries) {
    for (const { dir, tree } of globs.map(parse)) {
      const table = tree ? trees : files;
      if (!table.has(dir)) table.set(dir, owner);
    }
  }
  return (file) => {
    const path = file.normalize('NFC');
    if (files.has(path)) return files.get(path);
    for (let end = path.lastIndexOf('/'); end > 0; end = path.lastIndexOf('/', end - 1)) {
      if (trees.has(path.slice(0, end))) return trees.get(path.slice(0, end));
    }
    return trees.get('');
  };
}

/** A test for "is this file covered", for a list of paths. */
export function matcher(globs) {
  const ownerOf = ownerIndex([[true, globs]]);
  return (file) => ownerOf(file) === true;
}

export const matches = (glob, file) => matcher([glob])(file);

const fold = (text) => text.toUpperCase().toLowerCase();

/**
 * Whether two paths can cover the same file. Conservative: a path without `/**` may name a folder, so
 * two paths meet when their names are equal or one is inside the other, whatever their form. Names are
 * compared without regard to case, because a case-insensitive disk would make `src/Auth` and `src/auth`
 * one folder. Folding goes through the capital, so that `\u017f` and `s`, or `\u03c2` and `\u03c3`, are the same letter.
 */
export function overlaps(a, b) {
  const [first, second] = [parse(a), parse(b)].map(({ dir }) => fold(dir));
  return first === second || inside(first, second) || inside(second, first);
}

/**
 * Whether a path covers a file: it is that file, or a folder above it, in the same folding as `overlaps`.
 * The file is a name and not a path form: a changed file may hold `*` or `{`.
 */
export function covers(path, file) {
  const dir = fold(parse(path).dir);
  const name = fold(file.normalize('NFC'));
  return name === dir || inside(name, dir);
}

/** Whether `inner`, whatever it covers, lies inside `outer`: what a plan may add to the paths it was registered with. */
export const contains = (outer, inner) => covers(outer, parse(inner).dir);
