/** `loop onboard map --input <file|->`: the report of one area, checked against the repo, and kept in that area and nowhere else. */
import { gateIsPresent, readConfig } from '../gate.mjs';
import { openMap, addRelations, setReport } from '../map-doc.mjs';
import { lockPath, readState } from '../onboarding.mjs';
import { save } from '../onboard-save.mjs';
import { parseJson, readInput, splitInput, takeFlag, usage } from '../onboard-io.mjs';
import { refused } from '../refusal.mjs';
import { scanStep, settled } from '../refresh.mjs';
import { checkLinks, checkReport } from '../report.mjs';
import { trackedFiles } from '../tracked.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Record the report of one area, from JSON. Every line of evidence is checked against the files. With --links <area>: only the relations of another area to a new one.';

const problem = (what) => refused([{ rule: 'map', what }]);

function contradictions(list) {
  if (list.length === 0) return [];
  return ["The repo contradicts the gate's config here. Nothing was changed: this is for the person to settle.", ...list.map((sentence) => `  ${sentence}`)];
}

/** What this area contradicted replaces what it contradicted before, so that the PR reads the last report and not the first. */
function withContradicts(state, { area, contradicts }) {
  const kept = Object.fromEntries(Object.entries(state.contradicts ?? {}).filter(([id]) => id !== area));
  return { ...state, contradicts: contradicts.length > 0 ? { ...kept, [area]: contradicts } : kept };
}

function apply({ root, now }, value) {
  const state = readState(root);
  if (state === null) return problem('onboarding was not started: run loop onboard start first');
  const doc = openMap(root);
  const ids = (doc.toJS().areas ?? []).map(({ id }) => id);
  if (ids.length === 0) return problem('the areas are not confirmed yet: run loop onboard answer areas first');
  const checked = checkReport(value, { root, ids, tracked: new Set(trackedFiles(root)) });
  if (checked.problems.length > 0) return refused(checked.problems);
  setReport(doc, checked.area, checked.fields);
  const { progress, line } = save(root, { state: settled(withContradicts(state, checked), checked.area, 'report'), answers: state.answers, doc, gate: gateIsPresent(readConfig(root)), now });
  const { all, mapped, missing } = progress.areas;
  const count = `Saved the report of ${checked.area}. ${mapped.length} of ${all.length} areas are mapped${missing.length > 0 ? `; still to map: ${missing.join(', ')}` : ''}.`;
  return { code: 0, out: [count, ...contradictions(checked.contradicts), line].join('\n') };
}

/** What a scan added and what it replaced, in words. */
const changes = (added, updated) => ` Added ${added}, updated the evidence of ${updated.length}${updated.length > 0 ? ` (${updated.join('; ')})` : ''}.`;

/** The scan of one area for references to the new area `to`: only its relations to it change. */
function applyLinks(ctx, value, to) {
  const state = readState(ctx.root);
  if (state === null) return problem('onboarding was not started: run loop onboard start first');
  const doc = openMap(ctx.root);
  const ids = (doc.toJS().areas ?? []).map(({ id }) => id);
  const checked = checkLinks(value, { root: ctx.root, ids, tracked: new Set(trackedFiles(ctx.root)), to });
  if (checked.problems.length > 0) return refused(checked.problems);
  const { added, updated } = addRelations(doc, checked.area, checked.relations);
  const gate = gateIsPresent(readConfig(ctx.root));
  const { line } = save(ctx.root, { state: settled(state, checked.area, scanStep(to)), answers: state.answers, doc, gate, now: ctx.now });
  return { code: 0, out: [`Saved the relations of ${checked.area} to ${to}: ${checked.relations.length}.${changes(added, updated)}`, line].join('\n') };
}

export async function run(argv, ctx) {
  const { rest: other, input } = splitInput(argv);
  const { rest, value: links } = takeFlag(other, '--links');
  if (rest.length > 0 || input === undefined || (other.includes('--links') && links === undefined)) return usage('loop onboard map: it takes --input <file|->, the report of one area as JSON, or --links <area> with it for the relations to a new area.');
  const { value, error } = parseJson(readInput(input, ctx));
  if (error) return problem(error);
  return withLock(lockPath(ctx.root), () => (links === undefined ? apply(ctx, value) : applyLinks(ctx, value, links)));
}
