/** What is stale in the personas: one that is missing, a path in one that is gone, a command that changed, a proposal that waits. */
import { personaFile, personaStatus, proposalFile, readText, ROLES } from '../persona-files.mjs';
import { staleAreas } from '../persona-commands.mjs';
import { pathProblems } from '../persona-paths.mjs';
import { knownFiles } from '../tracked.mjs';

const refresh = (area) => `loop onboard refresh ${area}`;

export function personaItems(root, map) {
  const ids = (map.areas ?? []).map(({ id }) => id);
  const { missing, proposals } = personaStatus(root, ids);
  const tracked = knownFiles(root);
  const gone = ids.flatMap((area) => ROLES.flatMap((role) => {
    const text = readText(root, personaFile(area, role));
    return text === null ? [] : pathProblems(text, { root, tracked }).map((what) => ({ kind: 'persona-path', area, what: `the ${role} persona, ${what}`, fix: refresh(area) }));
  }));
  return [
    ...missing.map(({ area, role }) => ({ kind: 'persona-missing', area, what: `the ${role} persona is not on disk (${personaFile(area, role)})`, fix: refresh(area) })),
    ...gone,
    ...staleAreas(root, map).map(({ id, run }) => ({ kind: 'persona-command', area: id, what: `the builder does not hold the test command of the map (${run})`, fix: refresh(id) })),
    ...proposals.map(({ area, role }) => ({ kind: 'proposal', area, what: `${proposalFile(area, role)} waits for a choice`, fix: `take what you want of it into ${personaFile(area, role)}, then delete the proposal` })),
  ];
}
