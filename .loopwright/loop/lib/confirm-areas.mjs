/** The check of the `areas` answer: every area valid, none overlapping, and no source or test file left without a place. `view` is the survey's `sourceView`. */
import { matcher, normalise, overlaps, ownerIndex } from './globs.mjs';
import { uncovered } from './survey.mjs';
import { uncoveredUnits } from './uncovered-units.mjs';
import { REST } from './map.mjs';
import { isObject, unknownFields as unknown } from './shape.mjs';

export const ID = /^[a-z0-9-]+$/;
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

function leftOut({ unplaced, unplacedTests }) {
  const list = (title, files) => (files.length === 0 ? [] : [title, ...files.slice(0, SHOWN).map((file) => `  ${file}`), ...(files.length > SHOWN ? [`  and ${files.length - SHOWN} more`] : [])]);
  const counts = `${unplaced.length} source file${unplaced.length === 1 ? '' : 's'} and ${unplacedTests.length} test file${unplacedTests.length === 1 ? '' : 's'}`;
  return [`${counts} are covered by no area. If they belong to rest, answer with "rest": true. Else cover them:`, ...list('source files:', unplaced), ...list('test files:', unplacedTests)].join('\n');
}

/** `{ errors, areas }`: the problems of the shape, else the overlaps, else the files left without an area. */
function errorsOf(input, { view }) {
  const { tracked } = view;
  const taken = new Set();
  const checked = input.areas.map((area, index) => checkArea(area, index, taken, tracked));
  const areas = checked.map((one) => one.area);
  const errors = [...unknown(input, ['areas', 'rest'], 'areas'), ...checked.flatMap((one) => one.errors)];
  if (input.rest !== undefined && typeof input.rest !== 'boolean') errors.push('areas.rest must be true or false');
  if (errors.length > 0) return { errors, areas };
  const clashes = overlapsOf(areas);
  if (clashes.length > 0 || input.rest === true) return { errors: clashes, areas };
  const left = uncovered(view, ownerIndex(areas.map(({ id, paths }) => [id, paths])));
  return { errors: left.unplaced.length + left.unplacedTests.length > 0 ? [leftOut(left)] : [], areas };
}

export function confirmAreas(input, ctx) {
  if (!isObject(input) || !Array.isArray(input.areas) || input.areas.length === 0) {
    return { problems: [{ rule: 'areas', what: 'areas must be { "areas": [{ "id", "paths" }], "rest": true } with at least one area' }] };
  }
  const { errors, areas } = errorsOf(input, ctx);
  if (errors.length > 0) return { problems: errors.map((what) => ({ rule: 'areas', what })) };
  // What the person put in rest, so that the audit asks about what came after and not about this.
  // Recorded even when empty: a record with no `accepted` is one made before the audit existed.
  const rest = input.rest === true;
  return { problems: [], value: { areas, rest, accepted: rest ? uncoveredUnits(ctx.view, areas) : [] } };
}
