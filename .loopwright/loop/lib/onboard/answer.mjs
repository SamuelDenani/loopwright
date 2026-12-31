/** `loop onboard answer <key> --input <file|->`: one answer of the interview, checked, and kept in its own part of the map. */
import { QUESTIONS } from '../answers.mjs';
import { gateIsPresent, readConfig } from '../gate.mjs';
import { openMap, setAnswer } from '../map-doc.mjs';
import { lockPath, readState } from '../onboarding.mjs';
import { save } from '../onboard-save.mjs';
import { parseJson, readInput, splitInput, usage } from '../onboard-io.mjs';
import { refused } from '../refusal.mjs';
import { sourceView } from '../survey.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Record one answer of the interview, from JSON. Refused with every problem at once.';

const KEYS = QUESTIONS.map(({ key }) => key);

/** The record keeps the names of the areas that the map still has. */
function pruneNames(answers, ids) {
  if (!answers.names) return answers;
  const areas = Object.fromEntries(Object.entries(answers.names.areas).filter(([id]) => ids.includes(id)));
  return { ...answers, names: { ...answers.names, areas } };
}

function apply(ctx, key, value) {
  const { root, now } = ctx;
  const state = readState(root);
  if (state === null) return refused([{ rule: key, what: 'onboarding was not started: run loop onboard start first' }]);
  const config = readConfig(root);
  const gate = gateIsPresent(config);
  const question = QUESTIONS.find((one) => one.key === key);
  if (question.applies && !question.applies(gate)) return refused([{ rule: key, what: question.reason }]);
  const doc = openMap(root);
  const view = key === 'areas' ? sourceView(root) : null;
  const areaIds = (doc.toJS().areas ?? []).map(({ id }) => id);
  const checked = question.check(value, { root, view, areaIds });
  if (checked.problems.length > 0) return refused(checked.problems);
  const notes = setAnswer(doc, key, checked.value, { shared: view?.shared });
  const recorded = { ...state.answers, [key]: checked.value };
  const answers = key === 'areas' ? pruneNames(recorded, (doc.toJS().areas ?? []).map(({ id }) => id)) : recorded;
  const { line } = save(root, { state, answers, doc, gate, now });
  return { code: 0, out: [`Saved the answer for ${key}.`, ...notes, line].join('\n') };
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
