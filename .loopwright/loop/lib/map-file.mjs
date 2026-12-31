/** `map.yml` as it is written: from the answers of the interview and the reports that were accepted, in the order of the contract. */
import { writeYaml } from './files.mjs';
import { areaList, mapPath } from './map.mjs';

const REPORT_FIELDS = ['does', 'stack', 'entry', 'rules', 'relations', 'test'];
const sameList = (a, b) => [...a].sort().join('\n') === [...b].sort().join('\n');

/** The reports of `previous` that still hold: same id, same paths. The others are dropped, and `dropped` says why. */
export function keepReports(previous, areas) {
  const kept = {};
  const dropped = [];
  for (const old of (previous?.areas ?? []).filter(({ does }) => does)) {
    const now = areas.find(({ id }) => id === old.id);
    if (!now) dropped.push({ id: old.id, why: 'the area is gone' });
    else if (!sameList(now.paths, old.paths)) dropped.push({ id: old.id, why: 'its paths changed' });
    else kept[old.id] = Object.fromEntries(REPORT_FIELDS.map((field) => [field, old[field]]));
  }
  return { kept, dropped };
}

function areaEntry({ id, paths }, answers, reports) {
  const names = answers.names?.areas?.[id];
  return { id, paths, ...(names ? { names } : {}), ...reports[id] };
}

const shortcutsOf = (answers, gate) => {
  const acts = answers.shortcuts ?? {};
  return !gate && Object.keys(acts).length > 0 ? { measured: false, acts } : null;
};

/** `shared` comes from the survey, `gate` says whether the gate already knows the commands and the shortcuts. */
export function buildMap(answers, reports, { shared, gate }) {
  return {
    version: 1,
    product: answers.product ?? '',
    coordinator: answers.names?.coordinator ?? '',
    never: answers.never ?? [],
    offLimits: answers.offLimits ?? [],
    replacing: answers.replacing ?? [],
    shared,
    commands: gate ? {} : answers.commands ?? {},
    shortcuts: shortcutsOf(answers, gate),
    areas: areaList(answers.areas).map((area) => areaEntry(area, answers, reports)),
  };
}

export const writeMap = (root, map) => writeYaml(mapPath(root), map);
