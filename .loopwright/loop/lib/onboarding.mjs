/** `.loopwright/onboarding.yml`, where onboarding stands: what was done, what was answered, and what was written. */
import { join } from 'node:path';
import { askedWith } from './answers.mjs';
import { readYaml, writeYaml } from './files.mjs';
import { areaList } from './map.mjs';

export const PHASES = ['survey', 'interview', 'map', 'personas', 'check'];
const statePath = (root) => join(root, '.loopwright/onboarding.yml');
// In reports/, which a repo does not commit, so that a lock left behind is never published.
export const lockPath = (root) => join(root, '.loopwright/reports/onboarding.lock');

export const today = (now) => now.toISOString().slice(0, 10);

/** The state, or null before `start`. */
export function readState(root) {
  const state = readYaml(statePath(root));
  return state === null ? null : { phases: {}, answers: {}, written: {}, ...state };
}

export function writeState(root, state) {
  const phases = Object.fromEntries(PHASES.filter((phase) => state.phases[phase]).map((phase) => [phase, state.phases[phase]]));
  writeYaml(statePath(root), { ...state, phases });
}

/** What is answered and what is mapped, from the state and the map as they stand. */
export function progressOf(state, map, gate) {
  const asked = askedWith(gate).map(({ key }) => key);
  const all = areaList(state?.answers.areas).map(({ id }) => id);
  const mapped = all.filter((id) => map?.areas?.some((area) => area.id === id && area.does));
  return {
    answered: asked.filter((key) => key in (state?.answers ?? {})),
    missing: asked.filter((key) => !(key in (state?.answers ?? {}))),
    areas: { all, mapped, missing: all.filter((id) => !mapped.includes(id)) },
  };
}

/** Marks `interview` and `map` as done on `date`, or not done, from what is true now. */
export function syncPhases(state, progress, date) {
  const done = { interview: progress.missing.length === 0, map: progress.areas.all.length > 0 && progress.areas.missing.length === 0 };
  for (const [phase, isDone] of Object.entries(done)) {
    if (isDone) state.phases[phase] ??= date;
    else delete state.phases[phase];
  }
}

/** The one thing to do next, or null when onboarding is complete. */
export function nextStep(state, progress, gate) {
  const done = state?.phases ?? {};
  if (!done.survey) return { phase: 'survey', action: 'start' };
  const question = askedWith(gate).find(({ key }) => progress.missing.includes(key));
  if (question) return { phase: 'interview', action: 'answer', key: question.key, expects: question.expects };
  if (progress.areas.missing.length > 0) return { phase: 'map', action: 'map', areas: progress.areas.missing };
  const later = PHASES.find((phase) => !done[phase]);
  return later ? { phase: later, action: later } : null;
}

const INPUT = '--input <file|->';

export function describeNext(next) {
  if (next === null) return 'Onboarding is complete.';
  if (next.action === 'start') return 'Next: loop onboard start';
  if (next.action === 'answer') return `Next: loop onboard answer ${next.key} ${INPUT} (expects ${next.expects})`;
  if (next.action === 'map') return `Next: map the areas that are missing (${next.areas.join(', ')}) with loop onboard map ${INPUT}, one report each`;
  return `Next: loop onboard ${next.action}`;
}
