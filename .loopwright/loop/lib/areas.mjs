/**
 * The areas of a plain repo, from the folders: the ones directly under each
 * source root that hold at least five source files. A repo with fewer than 40
 * source files is one area. A test folder that mirrors an area joins it.
 */
import { posix } from 'node:path';
import { normalise, overlaps } from './globs.mjs';
import { TEST_DIRS, isTest, languageOf, testSubject } from './languages.mjs';

export const MIN_FOLDER = 5;
export const MIN_REPO = 40;
const MAX_DESCENT = 3;
const CONTAINERS = ['src', 'lib', 'app', 'source', 'internal', 'pkg', 'cmd'];

/** Folders one level under `base` that hold `MIN_FOLDER` sources or more. Files directly in `base` are not in any. */
function unitsUnder(sources, base) {
  const prefix = base === '' ? '' : `${base}/`;
  const counts = new Map();
  for (const path of sources.filter((file) => file.startsWith(prefix))) {
    const rest = path.slice(prefix.length);
    if (!rest.includes('/')) continue;
    const child = prefix + rest.slice(0, rest.indexOf('/'));
    counts.set(child, (counts.get(child) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count >= MIN_FOLDER).map(([dir]) => dir).sort();
}

/**
 * The folders of a repo. Under the roots that the gate names, or, with none, under
 * the usual ones and the top-level folders. One folder that holds everything is a
 * root of its own, so it is opened.
 */
export function folderUnits(sources, roots = []) {
  const found = roots.length > 0 ? roots : CONTAINERS.filter((name) => sources.some((path) => path.startsWith(`${name}/`)));
  const top = roots.length > 0 ? [] : unitsUnder(sources, '').filter((dir) => !CONTAINERS.includes(dir));
  let units = [...found.flatMap((name) => unitsUnder(sources, name)), ...top].sort();
  for (let depth = 0; depth < MAX_DESCENT && units.length === 1; depth += 1) {
    const deeper = unitsUnder(sources, units[0]);
    if (deeper.length === 0) break;
    units = deeper;
  }
  return units;
}

const slug = (text) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'area';

/** The folder's name when it is alone with it, else its whole path, and a number when even that repeats. */
export function idsFor(dirs) {
  const taken = new Set();
  const names = dirs.map((dir) => slug(posix.basename(dir)));
  return dirs.map((dir, index) => {
    const base = names.filter((name) => name === names[index]).length === 1 ? names[index] : slug(dir);
    let id = base;
    for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
    taken.add(id);
    return id;
  });
}

/** Test folders and files, under a top test folder, named for the one area that they mirror. */
function mirrorOf(testFile) {
  const [top, second, ...more] = testFile.split('/');
  if (!TEST_DIRS.includes(top) || second === undefined) return null;
  return more.length > 0 ? { name: second, path: `${top}/${second}/**` } : { name: testSubject(second), path: testFile };
}

/** Adds to each area the tests that mirror it, unless the name is shared or the path is claimed already. */
export function withMirrors(areas, testFiles) {
  const names = areas.map(({ dir }) => slug(posix.basename(dir)));
  const claimed = areas.flatMap(({ paths }) => paths);
  for (const file of testFiles) {
    const mirror = mirrorOf(file);
    const owners = mirror ? areas.filter((_, index) => names[index] === slug(mirror.name)) : [];
    if (owners.length !== 1 || owners[0].paths.includes(mirror.path)) continue;
    if (claimed.some((path) => overlaps(path, mirror.path))) continue;
    owners[0].paths.push(normalise(mirror.path));
    claimed.push(mirror.path);
  }
  return areas;
}

/** One area per folder: `{ id, dir, paths, origin }`, with the tests that mirror it. */
export function areasFromDirs(dirs, origin, files) {
  const ids = idsFor(dirs);
  const areas = dirs.map((dir, index) => ({ id: ids[index], dir, paths: [normalise(`${dir}/**`)], origin }));
  return withMirrors(areas, files.filter((file) => languageOf(file) && isTest(file)));
}
