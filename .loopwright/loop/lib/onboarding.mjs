/** `.loopwright/onboarding.yml`, where onboarding stands: what was done, what was answered, and what was written. */
import { join } from 'node:path';
import { askedWith } from './answers.mjs';
import { readYaml, writeYaml } from './files.mjs';
import { areaList, sameList } from './map.mjs';
import { pendingOf, scansOf } from './refresh.mjs';

// The key of the map that holds the answer, where it is not the key of the question.
const PART = { names: 'coordinator' };

export const PHASES = ['survey', 'interview', 'map', 'check', 'personas'];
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

/**
 * What is answered and what is mapped. The areas are the map's: once it has them it is the truth,
 * so an answer for the areas that the map does not hold is not an answer.
 */
export function progressOf(state, map, gate) {
  const asked = askedWith(gate).map(({ key }) => key);
  const areas = map?.areas ?? [];
  // The map is the truth: a recorded answer whose part is gone from it is not an answer.
  const holds = (key) => (key === 'areas' ? areas.length > 0 : map != null && Object.hasOwn(map, PART[key] ?? key));
  const given = (key) => key in (state?.answers ?? {}) && holds(key);
  const all = areas.map(({ id }) => id);
  // An area that is being refreshed keeps its old report, and is still to map until the new one comes.
  const mapped = areas.filter(({ id, does }) => does && !pendingOf(state, id).includes('report')).map(({ id }) => id);
  return {
    answered: asked.filter(given),
    missing: asked.filter((key) => !given(key)),
    // After an `add`, each other area owes a scan for references to the new one.
    areas: { all, mapped, missing: all.filter((id) => !mapped.includes(id)), scans: scansOf(state, all) },
  };
}

/** One line when the state records areas that the map no longer holds, or none. */
export function disagreement(state, map) {
  if (!state?.answers.areas) return null;
  const actual = map?.areas ?? [];
  const record = areaList(state.answers.areas);
  const same = record.length === actual.length && record.every(({ id, paths }) => {
    const found = actual.find((area) => area.id === id);
    return found && sameList(found.paths, paths);
  });
  return same ? null : 'map.yml and onboarding.yml disagree about the areas: map.yml wins. Answer the areas again to bring the record in line.';
}

/** Marks `interview` and `map` as done on `date`, or not done, from what is true now. */
export function syncPhases(state, progress, date) {
  const done = { interview: progress.missing.length === 0, map: progress.areas.all.length > 0 && progress.areas.missing.length === 0 && progress.areas.scans.length === 0 };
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
  if (progress.areas.scans.length > 0) return { phase: 'map', action: 'links', scans: progress.areas.scans };
  const later = PHASES.find((phase) => !done[phase]);
  return later ? { phase: later, action: later } : null;
}

const INPUT = '--input <file|->';

export function describeNext(next) {
  if (next === null) return 'Onboarding is complete.';
  if (next.action === 'start') return 'Next: loop onboard start';
  if (next.action === 'answer') return `Next: loop onboard answer ${next.key} ${INPUT} (expects ${next.expects})`;
  if (next.action === 'map') return `Next: map the areas that are missing (${next.areas.join(', ')}) with loop onboard map ${INPUT}, one report each`;
  if (next.action === 'links') return `Next: ${[...new Set(next.scans.map(({ to }) => to))].map((to) => `look for references to ${to} in ${next.scans.filter((scan) => scan.to === to).map(({ area }) => area).join(', ')}, and send each with loop onboard map --links ${to} ${INPUT}`).join('; ')}`;
  if (next.action === 'personas') return `Next: write the personas that are missing, a builder and a reviewer for each area, with loop onboard personas ${INPUT}, one persona each`;
  return `Next: loop onboard ${next.action}${next.action === 'check' ? ' [--input <file|->]' : ''}`;
}
