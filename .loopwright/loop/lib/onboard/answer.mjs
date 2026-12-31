/** `loop onboard answer <key> --input <file|->`: one answer of the interview, checked, and kept. */
import { QUESTIONS } from '../answers.mjs';
import { gateIsPresent, readConfig } from '../gate.mjs';
import { keepReports } from '../map-file.mjs';
import { areaList, readMap } from '../map.mjs';
import { lockPath, readState } from '../onboarding.mjs';
import { save } from '../onboard-save.mjs';
import { parseJson, readInput, splitInput, usage } from '../onboard-io.mjs';
import { refused } from '../refusal.mjs';
import { survey } from '../survey.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Record one answer of the interview, from JSON. Refused with every problem at once.';

const KEYS = QUESTIONS.map(({ key }) => key);

/** A new `areas` answer: the names of areas that are gone go, and so do the reports that no longer hold. Says what it dropped. */
function followAreas(answers, previous) {
  const ids = areaList(answers.areas).map(({ id }) => id);
  const notes = [];
  let kept = answers;
  const gone = Object.keys(answers.names?.areas ?? {}).filter((id) => !ids.includes(id));
  if (gone.length > 0) {
    const areas = Object.fromEntries(Object.entries(answers.names.areas).filter(([id]) => ids.includes(id)));
    kept = { ...answers, names: { ...answers.names, areas } };
    notes.push(`Dropped the names of ${gone.join(', ')}: the area is gone.`);
  }
  const { kept: reports, dropped } = keepReports(previous, areaList(answers.areas));
  notes.push(...dropped.map(({ id, why }) => `Dropped the report of ${id}: ${why}. It has to be mapped again.`));
  return { answers: kept, reports, notes };
}

function apply(ctx, key, value) {
  const { root, now } = ctx;
  const state = readState(root);
  if (state === null) return refused([{ rule: key, what: 'onboarding was not started: run loop onboard start first' }]);
  const config = readConfig(root);
  const gate = gateIsPresent(config);
  const question = QUESTIONS.find((one) => one.key === key);
  if (question.applies && !question.applies(gate)) return refused([{ rule: key, what: question.reason }]);
  const checked = question.check(value, { root, config, gate, answers: state.answers });
  if (checked.problems.length > 0) return refused(checked.problems);
  const previous = readMap(root);
  const next = { ...state.answers, [key]: checked.value };
  const followed = key === 'areas' ? followAreas(next, previous) : { answers: next, reports: keepReports(previous, areaList(next.areas)).kept, notes: [] };
  const { line } = save(root, { state, answers: followed.answers, reports: followed.reports, shared: survey(root).shared, gate, now });
  return { code: 0, out: [`Saved the answer for ${key}.`, ...followed.notes, line].join('\n') };
}

export async function run(argv, ctx) {
  const { rest, input } = splitInput(argv);
  if (rest.length !== 1) return usage(`loop onboard answer: it takes one key (${KEYS.join(', ')}) and --input <file|->.`);
  const [key] = rest;
  if (!KEYS.includes(key)) return usage(`loop onboard answer: no question "${key}". The keys are ${KEYS.join(', ')}.`);
  if (input === undefined) return usage('loop onboard answer: it needs --input <file|->, the answer as JSON.');
  const { value, error } = parseJson(readInput(input, ctx));
  if (error) return refused([{ rule: key, what: error }]);
  return withLock(lockPath(ctx.root), () => apply(ctx, key, value));
}
