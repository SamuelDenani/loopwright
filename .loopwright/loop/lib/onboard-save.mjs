/** The one way onboarding writes: the map document, then the state, with its phases brought up to date. */
import { writeMap } from './map-doc.mjs';
import { describeNext, progressOf, syncPhases, today, writeState } from './onboarding.mjs';
import { standing } from './standing.mjs';

/** Returns the line that says what comes next. */
export function save(root, { state, answers, doc, gate, now }) {
  writeMap(root, doc);
  const next = { ...state, answers, phases: { ...state.phases } };
  const progress = progressOf(next, doc.toJS(), gate);
  syncPhases(next, progress, today(now));
  writeState(root, next);
  return { progress, line: describeNext(standing(root, next, doc.toJS(), gate).next) };
}
