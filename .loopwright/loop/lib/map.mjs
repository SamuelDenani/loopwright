/** `.loopwright/map.yml`: what onboarding learned about this repo. */
import { join } from 'node:path';
import { readYaml } from './files.mjs';
import { ownerIndex } from './globs.mjs';
import { isObject } from './shape.mjs';

/** Files that no area covers belong here, so that no agent touches a file without a persona. */
export const REST = 'rest';

export const mapPath = (root) => join(root, '.loopwright/map.yml');

const isTexts = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');

function must(path, key, ok, what) {
  if (!ok) throw new Error(`${path}: ${key} must be ${what}`);
}

function checkCommands(path, commands) {
  must(path, 'commands', isObject(commands), 'a mapping of a name to its command');
  for (const [name, command] of Object.entries(commands)) must(path, `commands.${name}`, typeof command === 'string', 'text');
}

function checkShortcuts(path, shortcuts) {
  must(path, 'shortcuts', isObject(shortcuts), 'a mapping with `acts`');
  const acts = shortcuts.acts ?? {};
  must(path, 'shortcuts.acts', isObject(acts), 'a mapping of an act to its spellings');
  for (const [act, spellings] of Object.entries(acts)) must(path, `shortcuts.acts.${act}`, isTexts(spellings), 'a list of text');
}

function checkAreas(path, areas) {
  must(path, 'areas', Array.isArray(areas), 'a list');
  areas.forEach((area, index) => {
    must(path, `areas[${index}]`, isObject(area) && typeof area.id === 'string', 'a mapping with an `id`');
    must(path, `areas[${index}].paths`, isTexts(area.paths), 'a list of paths');
    must(path, `areas[${index}].id`, areas.findIndex((other) => other.id === area.id) === index, `used once, and "${area.id}" is used twice`);
  });
}

/** It is committed and edited by hand, so each part that somebody reads is checked before anybody does. */
function validate(path, map) {
  must(path, 'the map', isObject(map), 'a mapping');
  if (map.commands != null) checkCommands(path, map.commands);
  if (map.shortcuts != null) checkShortcuts(path, map.shortcuts);
  checkAreas(path, map.areas ?? []);
  return map;
}

/** The map, or null before there is one. Throws, naming the file and the key, when a part that is read has the wrong shape. */
export function readMap(root) {
  const map = readYaml(mapPath(root));
  return map === null ? null : validate(mapPath(root), map);
}

export const sameList = (a, b) => [...a].sort().join('\n') === [...b].sort().join('\n');

/** The areas of a confirmed answer, with `rest` last unless an area already covers the whole repo. */
export function areaList(confirmed) {
  const areas = confirmed?.areas ?? [];
  if (areas.length === 0 || areas.some(({ paths }) => paths.includes('**'))) return areas;
  return [...areas, { id: REST, paths: [] }];
}

/** The id of the area that a file belongs to, by the one rule that the survey uses (the nearest path wins), or `rest`. */
export const ownerOf = (map, file) => ownerIndex(map.areas.map(({ id, paths }) => [id, paths]))(file) ?? REST;
