import { safe } from './safe.mjs';

// The Agentistics versions this layer is written against. Only its releases get a new number: a build of its
// development branch says the number of the release it started from, so 2.269.0 covers newer code too.
const OLDEST = [2, 269, 0];
const NEXT_MAJOR = [3, 0, 0];
export const RANGE = `from ${OLDEST.join('.')} up to, not including, ${NEXT_MAJOR.join('.')}`;

const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** `version` is a bare number such as "2.275.0", with a pre-release or build after - or + allowed. It is data from outside, so it is never run. */
export function versionVerdict(version) {
  const parts = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(version))?.slice(1).map(Number);
  const shown = safe(version);
  if (!parts) return { kind: 'unreadable', sentence: `Cannot read the Agentistics version ("${shown}"). This Loopwright supports ${RANGE}.` };
  if (compare(parts, OLDEST) < 0) return { kind: 'older', sentence: `Agentistics ${shown} is older than this Loopwright supports (${RANGE}).` };
  if (compare(parts, NEXT_MAJOR) >= 0) return { kind: 'newer', sentence: `Agentistics ${shown} is newer than this Loopwright supports (${RANGE}).` };
  return undefined;
}

/** Undefined when it is in range, else one sentence that says what is wrong and the range, with no way out in it. */
export const versionProblem = (version) => versionVerdict(version)?.sentence;
