/** What is stale in the map and the personas, as items: `{ kind, area, what, fix }`, or `{ note: true, kind, area, what }`. */
import { contains } from '../globs.mjs';
import { REST } from '../map.mjs';
import { readState } from '../onboarding.mjs';
import { sourceView } from '../survey.mjs';
import { uncoveredUnits } from '../uncovered-units.mjs';
import { evidenceItems } from './evidence.mjs';
import { personaItems } from './personas.mjs';

const WHY = 'holds source that no area covers, and nobody accepted it when the areas were confirmed';

function uncoveredItems(root, map) {
  const accepted = readState(root)?.answers.areas?.accepted ?? [];
  const units = uncoveredUnits(sourceView(root), map.areas ?? [], (map.offLimits ?? []).map(({ path }) => path));
  return units.filter((unit) => !accepted.some((one) => contains(one, unit)))
    .map((unit) => ({ kind: 'uncovered', area: REST, what: `${unit} ${WHY}`, fix: `loop onboard add '${unit}'` }));
}

export const mapItems = (root, map) => [...evidenceItems(root, map), ...uncoveredItems(root, map), ...personaItems(root, map)];
