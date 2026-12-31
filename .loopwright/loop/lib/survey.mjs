/**
 * What `loop survey` finds: the areas of this repo, proposed, as plain data. It
 * reads what git tracks and the config of the gate, runs no model, and writes
 * nothing. The person confirms the list afterwards.
 */
import { resolveCollector } from '../../scripts/run-report.mjs';
import { MIN_FOLDER, MIN_REPO, areasFromDirs, folderUnits } from './areas.mjs';
import { configuredCollectors, gateIsPresent, readConfig } from './gate.mjs';
import { ownerIndex } from './globs.mjs';
import { LOCKFILES, isTest, isVendored, languageOf, languageOfExtension } from './languages.mjs';
import { trackedFiles } from './tracked.mjs';
import { sourceRules } from './sources.mjs';
import { packageDirs } from './workspaces.mjs';
import { posix } from 'node:path';

const WHOLE_REPO = { id: 'main', dir: '', paths: ['**'], origin: 'repo' };
const NO_GATE = 'No gate was found, so the commands of this repo are unknown (null) and the person will be asked for them.';
const AGENT = /(?:^|\/)\.claude\/agents\/[^/]+\.md$/;

/** Languages, most used first. */
function countLanguages(paths) {
  const counts = new Map();
  for (const path of paths) counts.set(languageOf(path), (counts.get(languageOf(path)) ?? 0) + 1);
  return [...counts].map(([name, files]) => ({ name, files })).sort((a, b) => b.files - a.files || (a.name < b.name ? -1 : 1));
}

/** With a gate, the languages it was set up for. Without, the ones the files are written in. */
function languagesOf(config, gate, code) {
  const counted = countLanguages(code);
  if (!gate) return counted;
  const names = [...new Set((config.sources.extensions ?? []).map(languageOfExtension).filter(Boolean))];
  return names.map((name) => ({ name, files: counted.find((entry) => entry.name === name)?.files ?? 0 }));
}

/**
 * Packages that a workspace file names are taken as they are. Manifests that
 * were only found are taken when they hold half of the source: a repo with
 * three examples next to its real code is not three areas.
 */
function packagesOf(root, files, sources) {
  const { dirs, notes, declared } = packageDirs(root, files);
  const folders = new Set(dirs);
  const inside = sources.filter((file) => {
    for (let end = file.lastIndexOf('/'); end > 0; end = file.lastIndexOf('/', end - 1)) if (folders.has(file.slice(0, end))) return true;
    return false;
  }).length;
  if (dirs.length < 2 || declared || inside * 2 >= sources.length) return { dirs, notes, declared };
  return { dirs: [], notes: [...notes, `Found ${dirs.length} manifests (${dirs.join(', ')}), but they hold ${inside} of ${sources.length} source files, so they are not taken for the areas.`] };
}

/** `view` is what is worth reading: `files`, in them the `sources` that the rules count, and the `roots` of the gate. */
function proposeAreas(root, { files, sources, roots }) {
  const { dirs, notes } = packagesOf(root, files, sources);
  const attempts = [
    () => (dirs.length >= 2 ? areasFromDirs(dirs, 'workspace', files) : null),
    () => (sources.length < MIN_REPO ? null : areasFromDirs(folderUnits(sources, roots), 'folder', files)),
  ];
  for (const attempt of attempts) {
    const made = attempt();
    if (made?.areas.length > 0) return { areas: made.areas, notes: [...notes, ...made.notes] };
    if (made) notes.push(...made.notes);
  }
  const why = sources.length < MIN_REPO ? `Fewer than ${MIN_REPO} source files` : `No folder holds ${MIN_FOLDER} source files`;
  return { areas: [{ ...WHOLE_REPO, paths: [...WHOLE_REPO.paths] }], notes: [...notes, `${why}: one area covers the repo.`] };
}

/** The area as it is handed on: what it covers, and what is written in it. `own` are its source files. */
function describeArea({ id, paths, origin }, own) {
  return { id, paths, stack: countLanguages(own).map(({ name }) => name), origin, sourceFiles: own.length };
}

/**
 * What is worth reading in a repo: `tracked`, then `files` that the rules keep, in them the
 * `code`, the `everySource` that is not a test, the `sources` that the gate counts, and the
 * `shared` lockfiles.
 */
export function sourceView(root) {
  const tracked = trackedFiles(root);
  const config = readConfig(root);
  const gate = gateIsPresent(config);
  const rules = sourceRules(config, gate);
  const files = tracked.filter(rules.kept);
  const code = files.filter((file) => languageOf(file));
  const everySource = code.filter((file) => !isTest(file));
  // Source that the roots do not name still shows, as unplaced, when no area covers it.
  const sources = rules.configured ? everySource.filter(rules.configured) : everySource;
  const shared = files.filter((file) => LOCKFILES.includes(posix.basename(file))).sort();
  return { tracked, config, gate, rules, files, code, everySource, sources, shared };
}

/** `{ unplaced, unplacedTests }`: the source files and the test files that no area covers. `ownerOf` says who owns a file, or nobody. */
export function uncovered({ everySource, code }, ownerOf) {
  const placed = (file) => ownerOf(file) !== undefined;
  return {
    unplaced: everySource.filter((file) => !placed(file)).sort(),
    unplacedTests: code.filter((file) => isTest(file) && !placed(file)).sort(),
  };
}

/** `{ gate, commands, languages, areas, unplaced, unplacedTests, shared, claudeMd, agents, notes }` for the repo at `root`. */
export function survey(root) {
  const view = sourceView(root);
  const { tracked, config, gate, rules, files, code, sources } = view;
  const { areas, notes } = proposeAreas(root, { files, sources, roots: rules.roots });
  const ownerOf = ownerIndex(areas.map(({ id, paths }) => [id, paths]));
  const own = new Map(areas.map(({ id }) => [id, []]));
  for (const file of sources) own.get(ownerOf(file))?.push(file);
  const commands = gate ? Object.fromEntries(configuredCollectors(config).map(([name, entry]) => [name, resolveCollector(name, entry, root).command])) : null;
  return {
    gate: { present: gate },
    commands,
    languages: languagesOf(config, gate, code),
    areas: areas.map((area) => describeArea(area, own.get(area.id))).sort((a, b) => (a.id < b.id ? -1 : 1)),
    ...uncovered(view, ownerOf),
    shared: view.shared,
    claudeMd: files.filter((file) => posix.basename(file) === 'CLAUDE.md').sort(),
    agents: tracked.filter((file) => AGENT.test(file) && !isVendored(file)).sort(),
    notes: gate ? notes : [NO_GATE, ...notes],
  };
}
