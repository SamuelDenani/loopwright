/** `loop onboard status`: the phases, and the next step. */
import { readConfig, gateIsPresent } from '../gate.mjs';
import { areasNote } from '../claude-areas.mjs';
import { readMap } from '../map.mjs';
import { describeRefresh } from '../refresh.mjs';
import { PHASES, describeNext, disagreement, readState } from '../onboarding.mjs';
import { usage } from '../onboard-io.mjs';
import { staleCommands } from '../persona-commands.mjs';
import { restOf } from '../rest-files.mjs';
import { standing } from '../standing.mjs';

export const summary = 'Where onboarding stands and what comes next. Exits 0 only when it is complete. --json for the skill.';

function textOf({ phases, questions, areas, personas, check, next, notes, refreshing }) {
  const total = questions.answered.length + questions.missing.length;
  const detail = {
    interview: `${questions.answered.length} of ${total} questions answered`,
    map: `${areas.mapped.length} of ${areas.all.length} areas mapped${areas.missing.length > 0 ? ` (missing: ${areas.missing.join(', ')})` : ''}${areas.scans.length > 0 ? ` (to scan for references to ${[...new Set(areas.scans.map(({ to }) => to))].join(', ')}: ${areas.scans.map(({ area }) => area).join(', ')})` : ''}`,
    personas: `${areas.all.length * 2 - personas.missing.length} of ${areas.all.length * 2} written${personas.missing.length > 0 ? ` (missing: ${personas.missing.map(({ area, role }) => `${area} ${role}`).join(', ')})` : ''}`,
    check: check.changed.length > 0 ? `the test of ${check.changed.join(', ')} was not checked as it is now` : '',
  };
  const lines = PHASES.map((phase) => `${phase.padEnd(10)} ${phases[phase] ? `done ${phases[phase]}` : 'not done'}${!phases[phase] && detail[phase] ? `: ${detail[phase]}` : ''}`);
  const waiting = personas.proposals.map(({ area, role }) => `${area} ${role}`);
  const proposals = waiting.length > 0 ? [`Proposals wait for a person (take them or delete them): ${waiting.join(', ')}.`] : [];
  return [...lines, ...(refreshing ? [refreshing] : []), ...proposals, ...notes, describeNext(next)].join('\n');
}

/** What each area contradicted in its last report, for the areas that the map still has. */
const contradictsOf = (state, ids) => Object.fromEntries(Object.entries(state?.contradicts ?? {}).filter(([id]) => ids.includes(id)));

/** The list of areas is written once the personas are on disk, so it is only missed from then on. */
const listNote = (root, map, holds) => (holds.map && holds.personas ? areasNote(root, map) : null);

export function run(argv, { root }) {
  const unknown = argv.filter((arg) => arg !== '--json');
  if (unknown.length > 0) return usage(`loop onboard status: unknown argument ${unknown.join(' ')}. The only one is --json.`);
  const gate = gateIsPresent(readConfig(root));
  const state = readState(root);
  const map = readMap(root);
  const { progress, personas, check, holds, phases, complete, next } = standing(root, state, map, gate);
  const result = {
    started: state !== null,
    complete,
    phases,
    next: next?.action === 'map' && next.areas.includes('rest') ? { ...next, rest: restOf(root, map) } : next,
    questions: { answered: progress.answered, missing: progress.missing },
    areas: progress.areas,
    refresh: state?.refresh ?? {},
    personas,
    check,
    contradicts: contradictsOf(state, progress.areas.all),
    notes: [disagreement(state, map), listNote(root, map, holds), ...staleCommands(root, map)].filter(Boolean),
  };
  return { code: complete ? 0 : 1, out: argv.includes('--json') ? JSON.stringify(result, null, 2) : textOf({ ...result, refreshing: describeRefresh(state, progress.areas.all) }) };
}
