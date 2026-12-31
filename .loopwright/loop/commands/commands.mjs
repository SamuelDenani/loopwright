/** Which commands this repo runs: what the gate runs or, with no gate, what a person gave. */
import { resolveCollector } from '../../scripts/run-report.mjs';
import { configuredCollectors, gateIsPresent, readConfig } from '../lib/gate.mjs';
import { readMap } from '../lib/map.mjs';

export const summary = 'The commands that this repo runs to check itself.';

function fromGate(root, config) {
  const configured = configuredCollectors(config);
  const names = configured.map(([name]) => name);
  const missing = Object.keys(config.collectors).filter((name) => !names.includes(name));
  const lines = configured.map(([name, entry]) => {
    const { command } = resolveCollector(name, entry, root);
    return `- ${name}: ${command}${entry.cwd ? ` (in ${entry.cwd})` : ''}`;
  });
  return [
    'The gate runs these here, with node_modules/.bin on the PATH.',
    'To run one the way it does: node .loopwright/scripts/run-report.mjs <name>',
    '',
    ...lines,
    ...(missing.length > 0 ? ['', `Not configured: ${missing.join(', ')}`] : []),
  ];
}

function fromMap(root) {
  const commands = Object.entries(readMap(root)?.commands ?? {});
  if (commands.length === 0) return ['This repo has no gate and no verdict. Its commands were never given, so none are known.'];
  return ['This repo has no gate and no verdict. A person gave these commands.', '', ...commands.map(([name, command]) => `- ${name}: ${command}`)];
}

export function run(_argv, { root }) {
  const config = readConfig(root);
  const lines = gateIsPresent(config) ? fromGate(root, config) : fromMap(root);
  return { code: 0, out: lines.join('\n') };
}
