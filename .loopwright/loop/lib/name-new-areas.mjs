import { setAnswer } from './map-doc.mjs';
import { resolveNames } from './names.mjs';

/** Once the names were answered, an area that came later is named too, and nobody else is touched. */
export function nameNewAreas(doc, state, answers) {
  if (!state.answers.names) return { answers };
  const resolved = resolveNames(doc.toJS(), {});
  if (resolved.problems.length > 0) return { problems: resolved.problems };
  setAnswer(doc, 'names', resolved.value);
  return { answers: { ...answers, names: resolved.value } };
}
