// The Agentistics versions this layer is written against: from 2.273.0, up to but not including 3.0.0.
const FROM = [2, 273, 0];
const BELOW = [3, 0, 0];
const RANGE = `${FROM.join('.')} up to, but not including, ${BELOW.join('.')}`;

const compare = (a, b) => {
  const at = a.findIndex((part, index) => part !== b[index]);
  return at < 0 ? 0 : a[at] - b[at];
};

// `agentop --version` prints `agentop v<x.y.z>` first. Returns undefined when it is in range, else one sentence with no way out in it.
export function versionProblem(text) {
  const first = String(text ?? '').trim().split('\n')[0];
  const match = /^agentop v(\d+)\.(\d+)\.(\d+)/.exec(first);
  if (!match) return `Could not read the Agentistics version from the output of \`agentop --version\` (${JSON.stringify(first)}); this needs Agentistics ${RANGE}.`;
  const version = match.slice(1).map(Number);
  if (compare(version, FROM) >= 0 && compare(version, BELOW) < 0) return undefined;
  return `Agentistics ${version.join('.')} is outside the range this needs (${RANGE}).`;
}
