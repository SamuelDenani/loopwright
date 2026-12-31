/** What `check` keeps to know that it still holds: a short hash of each area's test command, as it was run. */
import { createHash } from 'node:crypto';

const keyOf = (test) => (test ? createHash('sha256').update(JSON.stringify([test.run ?? '', test.needs ?? ''])).digest('hex').slice(0, 12) : 'none');

/** `{ <area>: key }` for the areas of the plain map. The reason that an area is red is not part of its test. */
export const testKeys = (map) => Object.fromEntries((map?.areas ?? []).map(({ id, test }) => [id, keyOf(test)]));

/** The areas whose test is not the one that was checked: changed since, or never checked. */
export function changedTests(state, map) {
  const before = state?.checked ?? {};
  return Object.entries(testKeys(map)).filter(([id, key]) => before[id] !== key).map(([id]) => id);
}

/** `{ <area>: reason }` of the areas that were accepted while red. */
export const redAreas = (map) => Object.fromEntries((map?.areas ?? []).filter(({ test }) => test?.red).map(({ id, test }) => [id, test.red]));

const areaNode = (doc, id) => doc.get('areas', true).items.find((node) => node.get('id') === id);

/** Writes why an area is red into its test, or takes the reason away (`reason` null). */
export function setRed(doc, id, reason) {
  const node = areaNode(doc, id);
  if (reason === null) node.deleteIn(['test', 'red']);
  else node.setIn(['test', 'red'], reason);
}
