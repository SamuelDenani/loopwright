/** `loop onboard status`: the phases, and the next step. */
import { readConfig, gateIsPresent } from '../gate.mjs';
import { changedTests, redAreas } from '../check-state.mjs';
import { readMap } from '../map.mjs';
import { PHASES, describeNext, disagreement, nextStep, progressOf, readState } from '../onboarding.mjs';
import { usage } from '../onboard-io.mjs';
import { personaStatus } from '../persona-files.mjs';

export const summary = 'Where onboarding stands and what comes next. Exits 0 only when it is complete. --json for the skill.';

function textOf({ phases, questions, areas, personas, check, next, notes }) {
  const total = questions.answered.length + questions.missing.length;
  const detail = {
    interview: `${questions.answered.length} of ${total} questions answered`,
    map: `${areas.mapped.length} of ${areas.all.length} areas mapped${areas.missing.length > 0 ? ` (missing: ${areas.missing.join(', ')})` : ''}`,
    personas: `${areas.all.length * 2 - personas.missing.length} of ${areas.all.length * 2} on disk${personas.missing.length > 0 ? ` (missing: ${personas.missing.map(({ area, role }) => `${area} ${role}`).join(', ')})` : ''}`,
    check: check.changed.length > 0 ? `the test of ${check.changed.join(', ')} was not checked as it is now` : '',
  };
  const lines = PHASES.map((phase) => `${phase.padEnd(10)} ${phases[phase] ? `done ${phases[phase]}` : 'not done'}${!phases[phase] && detail[phase] ? `: ${detail[phase]}` : ''}`);
  const waiting = personas.proposals.map(({ area, role }) => `${area} ${role}`);
  const proposals = waiting.length > 0 ? [`Proposals wait for a person (take them or delete them): ${waiting.join(', ')}.`] : [];
  return [...lines, ...proposals, ...notes, describeNext(next)].join('\n');
}

export function run(argv, { root }) {
  const unknown = argv.filter((arg) => arg !== '--json');
  if (unknown.length > 0) return usage(`loop onboard status: unknown argument ${unknown.join(' ')}. The only one is --json.`);
  const gate = gateIsPresent(readConfig(root));
  const state = readState(root);
  const map = readMap(root);
  const progress = progressOf(state, map, gate);
  // A date is kept for the day it was true. What is true now decides, so a date can be shown and still not count.
  const personas = personaStatus(root, progress.areas.all);
  const check = { changed: changedTests(state, map), red: redAreas(map) };
  const some = progress.areas.all.length > 0;
  const holds = {
    interview: progress.missing.length === 0,
    map: some && progress.areas.missing.length === 0,
    personas: some && personas.missing.length === 0,
    check: some && check.changed.length === 0,
  };
  const phases = Object.fromEntries(PHASES.map((phase) => [phase, (phase in holds && !holds[phase] ? null : state?.phases[phase]) ?? null]));
  const complete = PHASES.every((phase) => phases[phase]);
  const result = {
    started: state !== null,
    complete,
    phases,
    next: nextStep({ ...state, phases }, progress, gate),
    questions: { answered: progress.answered, missing: progress.missing },
    areas: progress.areas,
    personas,
    check,
    notes: [disagreement(state, map)].filter(Boolean),
  };
  return { code: complete ? 0 : 1, out: argv.includes('--json') ? JSON.stringify(result, null, 2) : textOf(result) };
}
