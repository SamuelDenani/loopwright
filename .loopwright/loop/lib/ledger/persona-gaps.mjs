/** What reviews said that a persona does not say. */

/** `[{ area, what, dispatch, task, at }]`: each area and text once, from the latest review that came back done with it and was not replaced. */
export function gapsOf(state) {
  const found = new Map();
  for (const one of Object.values(state.dispatches)) {
    const { answer, at } = one.returned ?? {};
    if (one.role !== 'reviewer' || answer?.outcome !== 'done') continue;
    for (const { area, what } of answer.personaGaps ?? []) {
      const key = `${area}\n${what}`;
      if (!found.has(key) || Date.parse(found.get(key).at) <= Date.parse(at)) found.set(key, { area, what, dispatch: one.id, task: one.task, at });
    }
  }
  return [...found.values()];
}
