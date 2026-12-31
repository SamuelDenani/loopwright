/** What a refresh still asks of an area. Its check is asked by taking the area's key out of `checked`. */
export const STEPS = ['report', 'builder', 'reviewer'];

export const pendingOf = (state, area) => state?.refresh?.[area] ?? [];

/** The state with `refresh` set, and the key gone when nothing is left to ask. */
function withRefresh(state, refresh) {
  const kept = Object.entries(state).filter(([key]) => key !== 'refresh');
  return Object.fromEntries(Object.keys(refresh).length > 0 ? [...kept, ['refresh', refresh]] : kept);
}

const others = (state, area) => Object.fromEntries(Object.entries(state.refresh ?? {}).filter(([id]) => id !== area));

const SCAN = 'links:';
const isScan = (step) => step.startsWith(SCAN);

/** Asks for the whole of `area` again: its report and its two personas. A scan that it still owes is kept. */
export const ask = (state, area) => withRefresh(state, { ...others(state, area), [area]: [...STEPS, ...pendingOf(state, area).filter(isScan)] });

/** Asks each of `areas` for its scan for references to the new area `to`. */
export const askScans = (state, to, areas) => withRefresh(state, { ...state.refresh, ...Object.fromEntries(areas.map((area) => [area, [...pendingOf(state, area).filter((step) => step !== SCAN + to), SCAN + to]])) });

/** The step of area `from`'s scan for references to `to`, as `settled` takes it. */
export const scanStep = (to) => SCAN + to;

/** `[{ area, to }]`: the areas of `ids` that still owe a scan for an area of `ids`, in the order of `ids`. */
export const scansOf = (state, ids) => ids.flatMap((area) => pendingOf(state, area).filter(isScan).map((step) => ({ area, to: step.slice(SCAN.length) }))).filter(({ to }) => ids.includes(to));

/** The state without what a refresh holds about areas that are not in `ids`: their entries, and the scans for them. */
export function forget(state, ids) {
  const kept = Object.entries(state.refresh ?? {})
    .filter(([area]) => ids.includes(area))
    .map(([area, steps]) => [area, steps.filter((step) => !isScan(step) || ids.includes(step.slice(SCAN.length)))])
    .filter(([, steps]) => steps.length > 0);
  return withRefresh(state, Object.fromEntries(kept));
}

const WORDS = { report: 'its report', builder: 'its builder persona', reviewer: 'its reviewer persona' };

/** One sentence for `status`: what each area under refresh still needs, or null when none. */
export function describeRefresh(state, ids) {
  const needs = ids.map((area) => [area, pendingOf(state, area).filter((step) => step in WORDS)]).filter(([, steps]) => steps.length > 0);
  const scans = scansOf(state, ids);
  const targets = [...new Set(scans.map(({ to }) => to))];
  const parts = [
    ...needs.map(([area, steps]) => `${area} still needs ${steps.map((step) => WORDS[step]).join(', ')}`),
    ...targets.map((to) => {
      const who = scans.filter((scan) => scan.to === to).map(({ area }) => area);
      return `${who.join(', ')} still ${who.length === 1 ? 'needs' : 'need'} to be scanned for references to ${to}`;
    }),
  ];
  return parts.length > 0 ? `Refresh under way: ${parts.join('; ')}.` : null;
}

/** The state with `step` of `area` done. */
export function settled(state, area, step) {
  const left = pendingOf(state, area).filter((one) => one !== step);
  return withRefresh(state, left.length > 0 ? { ...others(state, area), [area]: left } : others(state, area));
}
