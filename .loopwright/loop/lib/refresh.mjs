/** What a refresh still asks of an area. Its check is asked by taking the area's key out of `checked`. */
export const STEPS = ['report', 'builder', 'reviewer'];

export const pendingOf = (state, area) => state?.refresh?.[area] ?? [];

/** The state with `refresh` set, and the key gone when nothing is left to ask. */
function withRefresh(state, refresh) {
  const kept = Object.entries(state).filter(([key]) => key !== 'refresh');
  return Object.fromEntries(Object.keys(refresh).length > 0 ? [...kept, ['refresh', refresh]] : kept);
}

const others = (state, area) => Object.fromEntries(Object.entries(state.refresh ?? {}).filter(([id]) => id !== area));

/** Asks for the whole of `area` again: its report and its two personas. */
export const ask = (state, area) => withRefresh(state, { ...others(state, area), [area]: STEPS });

/** The state with `step` of `area` done. */
export function settled(state, area, step) {
  const left = pendingOf(state, area).filter((one) => one !== step);
  return withRefresh(state, left.length > 0 ? { ...others(state, area), [area]: left } : others(state, area));
}
