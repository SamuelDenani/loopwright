/**
 * Where onboarding stands, from the files as they are now and not from the dates. `status` says
 * it, and so does every command that prints what comes next, so that none of them says "complete"
 * when `status` would exit 1.
 */
import { changedTests, redAreas } from './check-state.mjs';
import { PHASES, nextStep, progressOf } from './onboarding.mjs';
import { personaStatus } from './persona-files.mjs';

export function standing(root, state, map, gate) {
  const progress = progressOf(state, map, gate);
  const personas = personaStatus(root, progress.areas.all, state?.refresh);
  const check = { changed: changedTests(state, map), red: redAreas(map) };
  const some = progress.areas.all.length > 0;
  const holds = {
    interview: progress.missing.length === 0,
    map: some && progress.areas.missing.length === 0 && progress.areas.scans.length === 0,
    personas: some && personas.missing.length === 0,
    check: some && check.changed.length === 0,
  };
  // A date is kept for the day it was true. What is true now decides, so a date can be shown and still not count.
  const phases = Object.fromEntries(PHASES.map((phase) => [phase, (phase in holds && !holds[phase] ? null : state?.phases[phase]) ?? null]));
  return { progress, personas, check, holds, phases, complete: PHASES.every((phase) => phases[phase]), next: nextStep({ ...state, phases }, progress, gate) };
}
