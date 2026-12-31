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

/** A test for "is this file covered", for a list of paths, that parses each path once. */
export function matcher(globs) {
  const parsed = globs.map(parse);
  return (file) => {
    const path = file.normalize('NFC');
    return parsed.some(({ dir, tree }) => (tree ? inside(path, dir) : path === dir));
  };
}

export const matches = (glob, file) => matcher([glob])(file);

/**
 * Whether two paths can cover the same file. Conservative: names are compared
 * without regard to case, because a case-insensitive disk would make
 * `src/Auth` and `src/auth` one folder.
 */
export function overlaps(a, b) {
  const [first, second] = [parse(a), parse(b)].map(({ dir, tree }) => ({ dir: dir.toLowerCase(), tree }));
  if (first.tree && second.tree) return first.dir === second.dir || inside(first.dir, second.dir) || inside(second.dir, first.dir);
  if (first.tree) return inside(second.dir, first.dir);
  if (second.tree) return inside(first.dir, second.dir);
  return first.dir === second.dir;
}
