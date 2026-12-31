/** `loop onboard map --input <file|->`: the report of one area, checked against the repo, and kept in that area and nowhere else. */
import { gateIsPresent, readConfig } from '../gate.mjs';
import { openMap, setReport } from '../map-doc.mjs';
import { lockPath, readState } from '../onboarding.mjs';
import { save } from '../onboard-save.mjs';
import { parseJson, readInput, splitInput, usage } from '../onboard-io.mjs';
import { refused } from '../refusal.mjs';
import { checkReport } from '../report.mjs';
import { trackedFiles } from '../tracked.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Record the report of one area, from JSON. Every line of evidence is checked against the files.';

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
  const { progress, line } = save(root, { state: withContradicts(state, checked), answers: state.answers, doc, gate: gateIsPresent(readConfig(root)), now });
  const { all, mapped, missing } = progress.areas;
  const count = `Saved the report of ${checked.area}. ${mapped.length} of ${all.length} areas are mapped${missing.length > 0 ? `; still to map: ${missing.join(', ')}` : ''}.`;
  return { code: 0, out: [count, ...contradictions(checked.contradicts), line].join('\n') };
}

export async function run(argv, ctx) {
  const { rest, input } = splitInput(argv);
  if (rest.length > 0 || input === undefined) return usage('loop onboard map: it takes --input <file|->, the report of one area as JSON.');
  const { value, error } = parseJson(readInput(input, ctx));
  if (error) return problem(error);
  return withLock(lockPath(ctx.root), () => apply(ctx, value));
}
