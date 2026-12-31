/**
 * The questions of the interview, in the order that they are asked, and the
 * check of each answer. A check returns `{ problems, value }`: every problem at
 * once, or the value as it is stored.
 */
import { SHORTCUTS } from '../../scripts/lib/shortcuts.mjs';
import { confirmAreas } from './confirm-areas.mjs';
import { normalise } from './globs.mjs';
import { areaList } from './map.mjs';
import { isObject, isSentence, unknownFields } from './shape.mjs';

const ok = (value) => ({ problems: [], value });
const refuse = (rule, what) => ({ problems: [{ rule, what }] });
const refuseAll = (rule, errors) => ({ problems: errors.map((what) => ({ rule, what })) });

/** `item(value, where)` gives `{ errors, value }`. */
function listOf(key, item) {
  return (input) => {
    if (!Array.isArray(input)) return refuse(key, `${key} must be a list; an empty list is an answer`);
    const results = input.map((value, index) => item(value, `${key}[${index}]`));
    const errors = results.flatMap((result) => result.errors);
    return errors.length > 0 ? refuseAll(key, errors) : ok(results.map((result) => result.value));
  };
}

const sentence = (value, where) =>
  isSentence(value) ? { errors: [], value: value.trim() } : { errors: [`${where} must be a sentence`] };

function pathWhy(value, where) {
  if (!isObject(value)) return { errors: [`${where} must be { "path", "why" }`] };
  const errors = unknownFields(value, ['path', 'why'], where);
  let path;
  try {
    path = normalise(value.path);
  } catch (error) {
    errors.push(`${where}.path: ${error.message}`);
  }
  if (!isSentence(value.why)) errors.push(`${where}.why must say why`);
  return { errors, value: { path, why: value.why?.trim() } };
}

/** `{ name: value }`, each key and value checked by `entry(key, value, where)`, which returns an error or null. */
function mappingOf(key, entry) {
  return (input) => {
    if (!isObject(input)) return refuse(key, `${key} must be a mapping; an empty one is an answer`);
    const errors = Object.entries(input).map(([name, value]) => entry(name, value, `${key}.${name}`)).filter(Boolean);
    return errors.length > 0 ? refuseAll(key, errors) : ok(input);
  };
}

const command = (name, value, where) => (isSentence(value) ? null : `${where} must be the command, as text`);
const spellings = (act, value, where) => {
  if (!(act in SHORTCUTS)) return `${where}: not an act; the acts are ${Object.keys(SHORTCUTS).join(', ')}`;
  return Array.isArray(value) && value.every(isSentence) ? null : `${where} must be a list of spellings`;
};

function product(input) {
  return typeof input === 'string' ? ok(input.trim()) : refuse('product', 'product must be text; an empty string is an answer');
}

function areaNameErrors(id, who, known) {
  const where = `names.areas.${id}`;
  if (!known.includes(id)) return [`${where}: no such area; the areas are ${known.join(', ')}`];
  if (!isObject(who)) return [`${where} must be { "builder", "reviewer" }`];
  const notText = ['builder', 'reviewer'].filter((role) => who[role] !== undefined && typeof who[role] !== 'string');
  return [...unknownFields(who, ['builder', 'reviewer'], where), ...notText.map((role) => `${where}.${role} must be text`)];
}

function nameErrors(input, known) {
  const errors = unknownFields(input, ['coordinator', 'areas'], 'names');
  if (input.coordinator !== undefined && typeof input.coordinator !== 'string') errors.push('names.coordinator must be text');
  return [...errors, ...Object.entries(input.areas ?? {}).flatMap(([id, who]) => areaNameErrors(id, who, known))];
}

/** Blanks are allowed here: filling them, and keeping every name different, is the personas' step. */
function names(input, { answers }) {
  const known = areaList(answers.areas).map(({ id }) => id);
  if (known.length === 0) return refuse('names', 'answer the areas first: the names are for the people of each area');
  if (!isObject(input)) return refuse('names', 'names must be { "coordinator", "areas": { "<id>": { "builder", "reviewer" } } }');
  const errors = nameErrors(input, known);
  if (errors.length > 0) return refuseAll('names', errors);
  const areas = Object.entries(input.areas ?? {}).map(([id, who]) => [id, { builder: (who.builder ?? '').trim(), reviewer: (who.reviewer ?? '').trim() }]);
  return ok({ coordinator: (input.coordinator ?? '').trim(), areas: Object.fromEntries(areas) });
}

const noGate = (gate) => !gate;

export const QUESTIONS = [
  { key: 'areas', check: confirmAreas, expects: 'JSON { "areas": [{ "id", "paths" }], "rest": true }: where each area lives, and whether files that no area covers go to rest' },
  { key: 'product', check: product, expects: 'JSON text: what the product is, in a sentence or two' },
  { key: 'never', check: listOf('never', sentence), expects: 'JSON list of sentences: what must never happen, repo-wide' },
  { key: 'offLimits', check: listOf('offLimits', pathWhy), expects: 'JSON list of { "path", "why" }: paths that no agent may change' },
  { key: 'replacing', check: listOf('replacing', pathWhy), expects: 'JSON list of { "path", "why" }: paths that are on the way out, so that nobody builds on them' },
  { key: 'commands', check: mappingOf('commands', command), applies: noGate, expects: 'JSON { "<name>": "<command>" }: the commands that this repo runs, since the gate detected none', reason: 'the gate runs the commands of this repo (see `loop commands`), so none are asked for' },
  { key: 'shortcuts', check: mappingOf('shortcuts', spellings), applies: noGate, expects: 'JSON { "<act>": ["<spelling>"] }: how the forbidden acts are written in this language', reason: 'the gate measures the shortcuts of this repo (see `loop shortcuts`), so none are asked for' },
  { key: 'names', check: names, expects: 'JSON { "coordinator": "", "areas": { "<id>": { "builder": "", "reviewer": "" } } }: names, blanks allowed' },
];

/** The questions that this repo is asked. */
export const askedWith = (gate) => QUESTIONS.filter(({ applies = () => true }) => applies(gate));
