/**
 * What a dispatch is: a role, a brief and the persona of the area that the paths belong to.
 * Pure: the map and the list of files come in as data, `{ problems, ... }` goes out, and the
 * prompt is text. Nothing here knows what opens the agent that reads it.
 */
import { count, listOf, objectOf, oneOf, text } from './fields.mjs';
import { normalise, overlaps, spells } from './globs.mjs';
import { REST } from './map.mjs';
import { whoOwns } from './personas.mjs';
import { isObject } from './shape.mjs';

export { promptOf } from './brief-prompt.mjs';

/** The model of each role when the brief names none. A shipped agent file says the same in its `model:` line. */
export const MODELS = { planner: 'opus', coder: 'sonnet', reviewer: 'opus', investigator: 'opus' };
export const ROLES = Object.keys(MODELS);

/** A reviewer takes the reviewer persona; the roles that make something take the builder. */
export const personaRole = (role) => (role === 'reviewer' ? 'reviewer' : 'builder');

const OPTIONAL = ['readFirst', 'area', 'model', 'modelReason'];
const CRITERION = objectOf({ id: text, action: text, effect: text, check: text });
const BY_ROLE = {
  coder: { step: objectOf({ n: count, of: count, text }) },
  reviewer: { reviews: listOf(text, 1), diff: text },
};

/** A path of the brief, written the way an area writes it. A reviewer reads, so only the others are kept out of the off limits. */
const pathIn = (limits) => (value, where) => {
  let path;
  try {
    path = normalise(value);
  } catch (error) {
    return { errors: [`${where}: ${error.message}`] };
  }
  const hit = limits.find((off) => overlaps(path, off.path));
  return hit ? { errors: [`${where}: ${path} is off limits, it overlaps ${hit.path} (${hit.why})`] } : { errors: [], value: path };
};

const fileIn = (tracked) => {
  const known = new Set(tracked);
  return (value, where) => {
    const checked = text(value, where);
    return checked.errors.length > 0 || known.has(checked.value) ? checked : { errors: [`${where}: ${checked.value} does not exist`] };
  };
};

function shapeOf(role, { map, tracked }) {
  const limits = role === 'reviewer' ? [] : (map.offLimits ?? []).filter(({ path }) => spells(path));
  return {
    role: oneOf(...ROLES), task: count, title: text, ...BY_ROLE[role],
    paths: listOf(pathIn(limits), 1), readFirst: listOf(fileIn(tracked)), criteria: listOf(CRITERION, 1),
    outside: listOf(text), done: text, area: text, model: text, modelReason: text,
  };
}

/** `{ errors, area, others }`: who leads, and who else the paths touch. A tie is the brief's to settle. */
function leadArea({ paths, area: wanted }, map, tracked) {
  const found = whoOwns(map, paths, tracked);
  const order = [...new Set([...map.areas.map(({ id }) => id), REST])];
  const touched = new Set([found.area, ...found.tie, ...found.others].filter(Boolean));
  if (wanted === undefined) {
    if (found.tie.length === 0) return { errors: [], area: found.area, others: found.others };
    return { errors: [`brief.paths: the paths tie between ${found.tie.join(' and ')}; name the one that leads in "area"`] };
  }
  if (!order.includes(wanted)) return { errors: [`brief.area: no area "${wanted}"; the areas are ${order.join(', ')}`] };
  if (!touched.has(wanted)) return { errors: [`brief.area: ${wanted} owns none of the paths, which belong to ${[...touched].join(', ')}`] };
  return { errors: [], area: wanted, others: order.filter((id) => touched.has(id) && id !== wanted) };
}

/** The problems between fields that are fine alone. */
function acrossFields(value, bad) {
  const ids = bad.includes('criteria') ? [] : value.criteria.map(({ id }) => id);
  const repeated = ids.filter((id, at) => ids.indexOf(id) !== at);
  const { step, model, modelReason, role } = value;
  return [
    ...(repeated.length > 0 ? [`brief.criteria: ${[...new Set(repeated)].join(', ')} is used twice`] : []),
    ...(step?.n > step?.of ? [`brief.step: n is ${step.n}, above of, which is ${step.of}`] : []),
    ...(model !== undefined && model !== MODELS[role] && modelReason === undefined
      ? [`brief.modelReason: ${model} is not the model of a ${role}, which is ${MODELS[role]}; say why in modelReason`] : []),
  ];
}

/**
 * `{ problems }`, every one at once, or `{ problems: [], brief, area, others, model }`: the brief as
 * kept, the area that leads, the other areas that the paths touch, and the model of the dispatch.
 * `map` is the map as read, and `tracked` the files that git knows, for the paths of `readFirst`.
 */
export function checkBrief(input, ctx) {
  const refuse = (errors) => ({ problems: errors.map((what) => ({ rule: 'brief', what })) });
  if (!isObject(input)) return refuse(['the brief must be a JSON object']);
  if (!ROLES.includes(input.role)) return refuse([`brief.role must be one of ${ROLES.join(', ')}`]);
  const { errors, value, bad } = objectOf(shapeOf(input.role, ctx), OPTIONAL)(input, 'brief');
  const lead = bad.includes('paths') ? { errors: [] } : leadArea(value, ctx.map, ctx.tracked);
  const all = [...errors, ...acrossFields(value, bad), ...lead.errors];
  if (all.length > 0) return refuse(all);
  return { problems: [], brief: { ...value, readFirst: value.readFirst ?? [] }, area: lead.area, others: lead.others, model: value.model ?? MODELS[value.role] };
}
