/** `loop onboard personas --input <file|->`: one persona, checked against the repo and saved at once. */
import { claudeProblem, writeAreas } from '../claude-areas.mjs';
import { gateIsPresent, readConfig } from '../gate.mjs';
import { openMap } from '../map-doc.mjs';
import { describeNext, lockPath, readState, today, writeState } from '../onboarding.mjs';
import { standing } from '../standing.mjs';
import { parseJson, readInput, splitInput, usage } from '../onboard-io.mjs';
import { checkPersona } from '../persona-check.mjs';
import { personaFile, personaStatus, placePersona, proposalFile } from '../persona-files.mjs';
import { refused } from '../refusal.mjs';
import { settled } from '../refresh.mjs';
import { knownFiles } from '../tracked.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Record one persona, from JSON { "area", "role", "body" }. Written at once, and kept beside the one that a person edited.';

const problem = (what) => refused([{ rule: 'personas', what }]);
const count = (list) => `${list.length} persona${list.length === 1 ? ' is' : 's are'}`;

function summaryOf(root, { checked: { area, role, name }, kept, note, missing, next, map }) {
  const saved = kept
    ? `${personaFile(area, role)} was edited by hand, so it is kept. The new text of ${name} is in ${proposalFile(area, role)}: take what you want of it, then delete the proposal.`
    : `Saved the ${role} persona of ${area} (${name}) in ${personaFile(area, role)}.`;
  const left = missing.length === 0 ? 'Every area has both personas.' : `${count(missing)} still to write: ${missing.map((one) => `${one.area} ${one.role}`).join(', ')}.`;
  const line = describeNext(standing(root, next, map, gateIsPresent(readConfig(root))).next);
  return [saved, ...(note ? [note] : []), left, line].join('\n');
}

function apply({ root, now }, value) {
  const state = readState(root);
  if (state === null) return problem('onboarding was not started: run loop onboard start first');
  const map = openMap(root).toJS();
  if ((map.areas ?? []).length === 0) return problem('the areas are not confirmed yet: run loop onboard answer areas first');
  const checked = checkPersona(value, { root, map, tracked: knownFiles(root) });
  if (checked.problems.length > 0) return refused(checked.problems);
  const claude = claudeProblem(root);
  if (claude) return problem(claude);
  const placed = placePersona(root, state.written, checked);
  if (placed.refusal) return problem(placed.refusal);
  const { written, kept, note } = placed;
  const next = settled({ ...state, written, phases: { ...state.phases } }, checked.area, checked.role);
  const { missing } = personaStatus(root, map.areas.map(({ id }) => id), next.refresh);
  if (missing.length === 0) next.phases.personas ??= today(now);
  else delete next.phases.personas;
  writeState(root, next);
  if (missing.length === 0) writeAreas(root, map);
  return { code: 0, out: summaryOf(root, { checked, kept, note, missing, next, map }) };
}

export async function run(argv, ctx) {
  const { rest, input } = splitInput(argv);
  if (rest.length > 0 || input === undefined) return usage('loop onboard personas: it takes --input <file|->, one persona as JSON { "area", "role", "body" }.');
  const { value, error } = parseJson(readInput(input, ctx));
  if (error) return problem(error);
  return withLock(lockPath(ctx.root), () => apply(ctx, value));
}
