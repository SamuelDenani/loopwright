/** `loop.maxParallel` of the host's config: how many tasks may run at once. Only the loop reads it; the engine does not. */

export const DEFAULT_PARALLEL = 3;

/** `{ value }`, or `{ problem }` for a value that is not a whole number from 1 up. A missing key or file gives the default. */
export function maxParallel(config) {
  const { loop } = config;
  if (loop !== undefined && (loop === null || typeof loop !== 'object' || Array.isArray(loop))) {
    return { problem: { rule: 'config', what: `loop must be an object, and it is ${JSON.stringify(loop)}` } };
  }
  const value = loop?.maxParallel;
  if (value === undefined) return { value: DEFAULT_PARALLEL };
  if (Number.isInteger(value) && value >= 1) return { value };
  return { problem: { rule: 'config', what: `loop.maxParallel must be a whole number from 1 up, and it is ${JSON.stringify(value)}` } };
}
