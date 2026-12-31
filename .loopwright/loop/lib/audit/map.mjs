/** What is stale in the map and the personas, as items: `{ kind, area, what, fix }`, or `{ note: true, kind, area, what }`. */
import { contains } from '../globs.mjs';
import { REST } from '../map.mjs';
import { readState } from '../onboarding.mjs';
import { sourceView } from '../survey.mjs';
import { uncoveredUnits } from '../uncovered-units.mjs';
import { evidenceItems } from './evidence.mjs';
import { personaItems } from './personas.mjs';

const WHY = 'holds source that no area covers, and nobody accepted it when the areas were confirmed';

const UNKNOWN = 'What the person accepted when the areas were confirmed was not recorded then, so the audit cannot tell. Answer the areas again to record it';

function uncoveredItems(root, map) {
  const { answers } = readState(root) ?? { answers: {} };
  const units = uncoveredUnits(sourceView(root), map.areas ?? [], (map.offLimits ?? []).map(({ path }) => path));
  // A record made before `accepted` existed, that put files in rest: nobody can say which.
  if (answers.areas?.rest === true && answers.areas.accepted === undefined) {
    return units.length === 0 ? [] : [{ note: true, kind: 'uncovered', area: REST, what: `${units.join(', ')} ${units.length === 1 ? 'holds' : 'hold'} source that no area covers. ${UNKNOWN}` }];
  }
  const accepted = answers.areas?.accepted ?? [];
  return units.filter((unit) => !accepted.some((one) => contains(one, unit)))
    .map((unit) => ({ kind: 'uncovered', area: REST, what: `${unit} ${WHY}`, fix: `loop onboard add '${unit}'` }));
}

export const mapItems = (root, map) => [...evidenceItems(root, map), ...uncoveredItems(root, map), ...personaItems(root, map)];
