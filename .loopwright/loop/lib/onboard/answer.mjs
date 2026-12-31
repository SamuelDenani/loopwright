/** `loop onboard answer <key> --input <file|->`: one answer of the interview, checked, and kept in its own part of the map. */
import { QUESTIONS } from '../answers.mjs';
import { gateIsPresent, readConfig } from '../gate.mjs';
import { openMap, setAnswer } from '../map-doc.mjs';
import { lockPath, readState } from '../onboarding.mjs';
import { save } from '../onboard-save.mjs';
import { parseJson, readInput, splitInput, usage } from '../onboard-io.mjs';
import { refused } from '../refusal.mjs';
import { sourceView } from '../survey.mjs';
import { resolveNames } from '../names.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Record one answer of the interview, from JSON. Refused with every problem at once.';

const KEYS = QUESTIONS.map(({ key }) => key);

const sentenceOf = ({ coordinator, areas }) => [`coordinator ${coordinator}`, ...Object.entries(areas).map(([id, who]) => `${id}: ${who.builder} builds, ${who.reviewer} reviews`)].join('; ');

/** An area that the answer leaves out is an area with blanks: it keeps the names that it has, and says so. */
function keptNames(key, value, map) {
  if (key !== 'names') return [];
  const kept = (map.areas ?? []).filter(({ id, names }) => names && !(id in (value?.areas ?? {}))).map(({ id }) => id);
  return kept.length > 0 ? [`Kept the names of ${kept.join(', ')}: the answer left them out, and nobody who has a name is renamed.`] : [];
}

const whoLine = (key, { names }) => (names && (key === 'names' || key === 'areas') ? [`Names: ${sentenceOf(names)}.`] : []);

/** Once the names were answered, an area that came later is named too, and nobody else is touched. */
function nameNewAreas(doc, state, answers) {
  if (!state.answers.names) return { answers };
  const resolved = resolveNames(doc.toJS(), {});
  if (resolved.problems.length > 0) return { problems: resolved.problems };
  setAnswer(doc, 'names', resolved.value);
  return { answers: { ...answers, names: resolved.value } };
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
  const map = doc.toJS();
  const checked = question.check(value, { root, view, map, areaIds: (map.areas ?? []).map(({ id }) => id) });
  if (checked.problems.length > 0) return refused(checked.problems);
  const notes = setAnswer(doc, key, checked.value, { shared: view?.shared });
  const recorded = { ...state.answers, [key]: checked.value };
  const named = key === 'areas' ? nameNewAreas(doc, state, recorded) : { answers: recorded };
  if (named.problems) return refused(named.problems);
  const { line } = save(root, { state, answers: named.answers, doc, gate, now });
  return { code: 0, out: [`Saved the answer for ${key}.`, ...notes, ...keptNames(key, value, map), ...whoLine(key, named.answers), line].join('\n') };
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
