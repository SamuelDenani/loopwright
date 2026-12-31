/**
 * What `loop survey` finds: the areas of this repo, proposed, as plain data. It
 * reads what git tracks and the config of the gate, runs no model, and writes
 * nothing. The person confirms the list afterwards.
 */
import { resolveCollector } from '../../scripts/run-report.mjs';
import { MIN_FOLDER, MIN_REPO, areasFromDirs, folderUnits } from './areas.mjs';
import { configuredCollectors, gateIsPresent, readConfig } from './gate.mjs';
import { matcher } from './globs.mjs';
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
  const inside = sources.filter((file) => dirs.some((dir) => file.startsWith(`${dir}/`))).length;
  if (dirs.length < 2 || declared || inside * 2 >= sources.length) return { dirs, notes, declared };
  return { dirs: [], notes: [...notes, `Found ${dirs.length} manifests (${dirs.join(', ')}), but they hold ${inside} of ${sources.length} source files, so they are not taken for the areas.`] };
}

/** `view` is what is worth reading: `files`, and in them the `code`, the `sources` that the rules count, and the `roots` of the gate. */
function proposeAreas(root, { files, sources, roots }) {
  const { dirs, notes } = packagesOf(root, files, sources);
  if (dirs.length >= 2) return { areas: areasFromDirs(dirs, 'workspace', files), notes };
  const units = sources.length < MIN_REPO ? [] : folderUnits(sources, roots);
  if (units.length > 0) return { areas: areasFromDirs(units, 'folder', files), notes };
  const why = sources.length < MIN_REPO ? `Fewer than ${MIN_REPO} source files` : `No folder holds ${MIN_FOLDER} source files`;
  return { areas: [{ ...WHOLE_REPO, paths: [...WHOLE_REPO.paths] }], notes: [...notes, `${why}: one area covers the repo.`] };
}

/** The area as it is handed on: what it covers, and what is written in it. */
function describeArea({ id, paths, origin }, sources) {
  const covers = matcher(paths);
  const own = sources.filter(covers);
  return { id, paths, stack: countLanguages(own).map(({ name }) => name), origin, sourceFiles: own.length };
}

/** `{ gate, commands, languages, areas, unplaced, unplacedTests, shared, claudeMd, agents, notes }` for the repo at `root`. */
export function survey(root) {
  const tracked = trackedFiles(root);
  const config = readConfig(root);
  const gate = gateIsPresent(config);
  const rules = sourceRules(config, gate);
  const files = tracked.filter(rules.kept);
  const code = files.filter((file) => languageOf(file));
  const everySource = code.filter((file) => !isTest(file));
  // Source that the roots do not name still shows, as unplaced, when no area covers it.
  const sources = rules.configured ? everySource.filter(rules.configured) : everySource;
  const { areas, notes } = proposeAreas(root, { files, sources, roots: rules.roots });
  const placed = matcher(areas.flatMap(({ paths }) => paths));
  const commands = gate ? Object.fromEntries(configuredCollectors(config).map(([name, entry]) => [name, resolveCollector(name, entry, root).command])) : null;
  return {
    gate: { present: gate },
    commands,
    languages: languagesOf(config, gate, code),
    areas: areas.map((area) => describeArea(area, sources)).sort((a, b) => (a.id < b.id ? -1 : 1)),
    unplaced: everySource.filter((file) => !placed(file)).sort(),
    unplacedTests: code.filter((file) => isTest(file) && !placed(file)).sort(),
    shared: files.filter((file) => LOCKFILES.includes(posix.basename(file))).sort(),
    claudeMd: files.filter((file) => posix.basename(file) === 'CLAUDE.md').sort(),
    agents: tracked.filter((file) => AGENT.test(file) && !isVendored(file)).sort(),
    notes: gate ? notes : [NO_GATE, ...notes],
  };
}
