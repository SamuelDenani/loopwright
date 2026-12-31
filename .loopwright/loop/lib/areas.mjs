/**
 * The areas of a plain repo, from the folders: the ones directly under each
 * source root that hold at least five source files. A repo with fewer than 40
 * source files is one area. A test folder that mirrors an area joins it.
 */
import { posix } from 'node:path';
import { normalise, overlaps, spells } from './globs.mjs';
import { TEST_DIRS, isTest, languageOf, testSubject } from './languages.mjs';

export const MIN_FOLDER = 5;
export const MIN_REPO = 40;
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
  // Opened for as long as one folder holds all of its level: a Maven layout is five folders deep.
  while (units.length === 1) {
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

/** Gives `path` to `area`, unless nobody can write it, or another area has it already, or part of it. */
function claim(area, path, claimed, tried) {
  if (tried.has(path)) return;
  tried.add(path);
  if (!spells(path) || claimed.some((other) => overlaps(other, path))) return;
  area.paths.push(normalise(path));
  claimed.push(path);
}

/** `tests/<name>/**` and `tests/<name>.test.*` go to the one area that is called `<name>`. */
function mirrorByName(areas, testFiles, claimed, tried) {
  const byName = new Map();
  for (const area of areas) {
    const name = slug(posix.basename(area.dir));
    byName.set(name, [...(byName.get(name) ?? []), area]);
  }
  for (const file of testFiles) {
    const mirror = mirrorOf(file);
    const owners = mirror ? (byName.get(slug(mirror.name)) ?? []) : [];
    if (owners.length === 1) claim(owners[0], mirror.path, claimed, tried);
  }
}

/** `src/main/<rest>` has its tests in `src/test/<rest>`, as Maven and Gradle lay them out. */
function mirrorByLayout(areas, testFiles, claimed, tried) {
  const testFolders = new Set(testFiles.flatMap((file) => file.split('/').slice(0, -1).map((_, index, parts) => parts.slice(0, index + 1).join('/'))));
  for (const area of areas) {
    const parts = area.dir.split('/');
    const main = parts.indexOf('main');
    const folder = main < 0 ? null : [...parts.slice(0, main), 'test', ...parts.slice(main + 1)].join('/');
    if (folder !== null && testFolders.has(folder)) claim(area, `${folder}/**`, claimed, tried);
  }
}

/** Adds to each area the tests that mirror it. */
export function withMirrors(areas, testFiles) {
  const claimed = areas.flatMap(({ paths }) => paths);
  const tried = new Set();
  mirrorByName(areas, testFiles, claimed, tried);
  mirrorByLayout(areas, testFiles, claimed, tried);
  return areas;
}

const NOT_SPELLED = 'its name cannot be written as an area path (`* ? { }`, a backslash or a leading `!`). Its files are unplaced.';

/**
 * `{ areas, notes }`: one area per folder, `{ id, dir, paths, origin }`, with the
 * tests that mirror it. A folder that cannot be written as an area path, or that
 * overlaps one before it (two spellings of the same name), is left out and named.
 */
export function areasFromDirs(dirs, origin, files) {
  const kept = [];
  const notes = [];
  for (const dir of dirs) {
    if (!spells(`${dir}/**`)) {
      notes.push(`${dir} is not proposed: ${NOT_SPELLED}`);
      continue;
    }
    const clash = kept.find((other) => overlaps(`${other}/**`, `${dir}/**`));
    if (clash) notes.push(`${dir} is not proposed: it overlaps ${clash}, which comes first.`);
    else kept.push(dir);
  }
  const ids = idsFor(kept);
  const areas = kept.map((dir, index) => ({ id: ids[index], dir, paths: [normalise(`${dir}/**`)], origin }));
  return { areas: withMirrors(areas, files.filter((file) => languageOf(file) && isTest(file))), notes };
}
