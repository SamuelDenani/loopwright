/** The one way onboarding writes: the map from the answers and the reports, then the state, with its phases brought up to date. */
import { buildMap, writeMap } from './map-file.mjs';
import { describeNext, nextStep, progressOf, syncPhases, today, writeState } from './onboarding.mjs';

/** Returns the line that says what comes next. `reports` are by area id, `shared` the files that almost every task touches. */
export function save(root, { state, answers, reports, shared, gate, now }) {
  const map = buildMap(answers, reports, { shared, gate });
  writeMap(root, map);
  const next = { ...state, answers, phases: { ...state.phases } };
  const progress = progressOf(next, map, gate);
  syncPhases(next, progress, today(now));
  writeState(root, next);
  return { progress, line: describeNext(nextStep(next, progress, gate)) };
}
