/** The check of the `areas` answer: every area valid, none overlapping, and no source file left without a place. */
import { languageOf } from './languages.mjs';
import { matcher, normalise, overlaps } from './globs.mjs';
import { sourceRules } from './sources.mjs';
import { trackedFiles } from './tracked.mjs';
import { REST } from './map.mjs';
import { isObject, unknownFields as unknown } from './shape.mjs';

const ID = /^[a-z0-9-]+$/;
const SHOWN = 30;

function pathsOf(area, where, tracked) {
  if (!Array.isArray(area.paths) || area.paths.length === 0) return { errors: [`${where}: needs at least one path`], paths: [] };
  const errors = [];
  const paths = [];
  for (const raw of area.paths) {
    try {
      const path = normalise(raw);
      if (tracked.some(matcher([path]))) paths.push(path);
      else errors.push(`${where}: ${path}: no tracked file matches it`);
    } catch (error) {
      errors.push(`${where}: ${error.message}`);
    }
  }
  return { errors, paths };
}

function checkArea(area, index, taken, tracked) {
  const where = isObject(area) && typeof area.id === 'string' ? area.id : `areas[${index}]`;
  if (!isObject(area)) return { errors: [`${where} must be { "id", "paths" }`] };
  const errors = unknown(area, ['id', 'paths'], where);
  if (typeof area.id !== 'string' || !ID.test(area.id)) errors.push(`${where}: id ${JSON.stringify(area.id)} must be lower-case letters, digits and -`);
  else if (area.id === REST) errors.push(`${where}: id "rest" is taken: it is where the files that no area covers go`);
  else if (taken.has(area.id)) errors.push(`${where}: id "${area.id}" is used twice`);
  taken.add(area.id);
  const found = pathsOf(area, where, tracked);
  return { errors: [...errors, ...found.errors], area: { id: area.id, paths: found.paths } };
}

function overlapsOf(areas) {
  const claims = areas.flatMap(({ id, paths }) => paths.map((path) => ({ id, path })));
  return claims.flatMap((one, index) => claims
    .slice(index + 1)
    .filter((other) => other.id !== one.id && overlaps(one.path, other.path))
    .map((other) => `${one.id} (${one.path}) and ${other.id} (${other.path}) overlap: a file belongs to one area`));
}

/** Source and test files, as the survey counts them, that no area covers. */
function uncovered(root, config, gate, tracked, areas) {
  const rules = sourceRules(config, gate);
  const covers = matcher(areas.flatMap(({ paths }) => paths));
  return tracked.filter((file) => rules.kept(file) && languageOf(file) && !covers(file)).sort();
}

function leftOut(files) {
  const shown = files.slice(0, SHOWN).map((file) => `  ${file}`);
  const more = files.length > SHOWN ? [`  and ${files.length - SHOWN} more`] : [];
  return [`${files.length} source files are covered by no area. If they belong to rest, answer with "rest": true. Else cover them:`, ...shown, ...more].join('\n');
}

/** `{ errors, areas }`: the problems of the shape, else the overlaps, else the files left without an area. */
function errorsOf(input, { root, config, gate }) {
  const tracked = trackedFiles(root);
  const taken = new Set();
  const checked = input.areas.map((area, index) => checkArea(area, index, taken, tracked));
  const areas = checked.map((one) => one.area);
  const errors = [...unknown(input, ['areas', 'rest'], 'areas'), ...checked.flatMap((one) => one.errors)];
  if (input.rest !== undefined && typeof input.rest !== 'boolean') errors.push('areas.rest must be true or false');
  if (errors.length > 0) return { errors, areas };
  const clashes = overlapsOf(areas);
  if (clashes.length > 0 || input.rest === true) return { errors: clashes, areas };
  const left = uncovered(root, config, gate, tracked, areas);
  return { errors: left.length > 0 ? [leftOut(left)] : [], areas };
}

export function confirmAreas(input, ctx) {
  if (!isObject(input) || !Array.isArray(input.areas) || input.areas.length === 0) {
    return { problems: [{ rule: 'areas', what: 'areas must be { "areas": [{ "id", "paths" }], "rest": true } with at least one area' }] };
  }
  const { errors, areas } = errorsOf(input, ctx);
  if (errors.length > 0) return { problems: errors.map((what) => ({ rule: 'areas', what })) };
  return { problems: [], value: { areas, rest: input.rest === true } };
}
