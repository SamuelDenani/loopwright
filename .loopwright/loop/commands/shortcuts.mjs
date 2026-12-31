/** The seven forbidden acts, and how this repo's language spells them. */
import { SHORTCUTS } from '../../scripts/lib/shortcuts.mjs';
import { gateIsPresent, readConfig } from '../lib/gate.mjs';
import { readMap } from '../lib/map.mjs';

export const summary = 'The seven forbidden shortcuts, and how they are spelled here.';

const INTRO = 'A green build is earned. These seven acts buy one, so they are forbidden here:';

const acts = Object.entries(SHORTCUTS).map(([id, entry]) => ({ id, ...entry }));
const line = (act, spellings) => `- ${act}: ${spellings.map((spelling) => `\`${spelling}\``).join(', ')}`;

function apart(entries) {
  const lines = entries.filter(({ spellings }) => spellings.length > 0).map(({ act, spellings }) => line(act, spellings));
  return lines.length > 0 ? ['', 'Forbidden, but not measured by the gate:', ...lines] : [];
}

function fromGate() {
  return [
    ...acts.map(({ act, measured }) => line(act, measured)),
    ...apart(acts.map(({ act, notMeasured }) => ({ act, spellings: notMeasured }))),
  ];
}

/** With no gate nothing is measured, whatever the map says. */
function fromMap(root) {
  const given = readMap(root)?.shortcuts?.acts ?? {};
  const spelled = apart(acts.map(({ id, act }) => ({ act, spellings: given[id] ?? [] })));
  const unknown = ['', "This repo has no gate, and no spelling is known. Go by the acts, in this language's own terms."];
  return [...acts.map(({ act }) => `- ${act}`), ...(spelled.length > 0 ? spelled : unknown)];
}

export function run(_argv, { root }) {
  const lines = gateIsPresent(readConfig(root)) ? fromGate() : fromMap(root);
  return { code: 0, out: [INTRO, '', ...lines].join('\n') };
}
