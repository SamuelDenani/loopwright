/**
 * What a dispatch is: a role, a brief and the persona of the area that the paths belong to.
 * Pure: the map and the list of files come in as data, `{ problems, ... }` goes out, and the
 * prompt is text. Nothing here knows what opens the agent that reads it.
 */
import { count, line, lineOrLines, lines, listOf, objectOf, oneOf, statement } from './fields.mjs';
import { normalise, overlaps, spells } from './globs.mjs';
import { taskField } from './ledger/ids.mjs';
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
export const CRITERION = objectOf({ id: line, action: line, effect: line, check: line });
const BY_ROLE = {
  planner: {},
  coder: {
    step: objectOf({ n: count, of: count, text: lines }), fix: lines,
    finding: lineOrLines, investigation: line, cause: objectOf({ at: line, what: statement }),
  },
  reviewer: { reviews: listOf(line, 1), diff: lines, scope: oneOf('step', 'branch') },
  investigator: { symptom: lines },
};

/** Every folder that a known file is in, in lower case: a path that names one has to be written as `dir/**`. */
const foldersOf = (tracked) => new Set(tracked.flatMap((file) => {
  const parts = file.toLowerCase().split('/').slice(0, -1);
  return parts.map((_, at) => parts.slice(0, at + 1).join('/'));
}));
const isTree = (path) => path.endsWith('**');

/** A path as an area writes it, or the reason that it is not one. */
export function pathOf(value, where) {
  const checked = line(value, where);
  if (checked.errors.length > 0) return checked;
  try {
    return { errors: [], value: normalise(checked.value) };
  } catch (error) {
    return { errors: [`${where}: ${error.message}`] };
  }
}

/** A path of the brief. A reviewer reads, so only the others are kept out of the off limits. */
const pathIn = (limits, folders) => (value, where) => {
  const checked = pathOf(value, where);
  const path = checked.value;
  if (path === undefined) return checked;
  if (!isTree(path) && folders.has(path.toLowerCase())) return { errors: [`${where}: ${path} is a folder here: write it as ${path}/**`] };
  const hit = limits.find((off) => overlaps(path, off.path));
  return hit ? { errors: [`${where}: ${path} is off limits, it overlaps ${hit.path} (${hit.why})`] } : { errors: [], value: path };
};

const fileIn = (tracked, folders) => {
  const known = new Set(tracked);
  return (value, where) => {
    const checked = pathOf(value, where);
    const path = checked.value;
    if (path === undefined) return checked;
    if (isTree(path) || folders.has(path.toLowerCase())) return { errors: [`${where}: ${path} is a folder: name a file in it`] };
    return known.has(path) ? checked : { errors: [`${where}: ${path} does not exist in this folder: a brief is made in the worktree of its task`] };
  };
};

/** The off limits of the map: an entry written as a bare folder covers what is under it. */
const limitsOf = ({ offLimits = [] }, folders) => offLimits.filter(({ path }) => spells(path)).map(({ path, why }) => {
  const own = normalise(path);
  return { path: !isTree(own) && folders.has(own.toLowerCase()) ? `${own}/**` : own, why };
});

function shapeOf(role, { map, tracked }, folders) {
  const limits = role === 'reviewer' ? [] : limitsOf(map, folders);
  return {
    role: oneOf(...ROLES), task: taskField, title: line, ...BY_ROLE[role],
    paths: listOf(pathIn(limits, folders), 1), readFirst: listOf(fileIn(tracked, folders)), criteria: listOf(CRITERION, 1),
    outside: listOf(line), done: line, area: line, model: line, modelReason: line,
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

/** A fix names its finding, and so does a cause: the ledger counts the fixes of one finding. */
function causeProblems({ role, fix, finding, cause, investigation }) {
  if (role !== 'coder') return [];
  const why = [[fix, 'a fix names the finding it fixes'], [cause, 'a cause is the cause of a finding'], [investigation, 'an investigation is of a finding']].find(([field]) => field !== undefined)?.[1];
  return [
    ...(why !== undefined && finding === undefined ? [`brief.finding is missing: ${why}, one line that stays the same between rounds`] : []),
    ...(cause !== undefined && investigation !== undefined ? ['brief: a coder brief carries investigation or cause, never both'] : []),
  ];
}

/** The problems between fields that are fine alone. */
function acrossFields(input, value, bad) {
  const ids = bad.includes('criteria') ? [] : value.criteria.map(({ id }) => id);
  const repeated = ids.filter((id, at) => ids.indexOf(id) !== at);
  const { step, role } = value;
  const { model, modelReason } = input;
  return [
    ...(role === 'coder' && (input.step === undefined) === (input.fix === undefined) ? ['brief: a coder brief carries exactly one of step and fix'] : []),
    ...causeProblems(input),
    ...(repeated.length > 0 ? [`brief.criteria: ${[...new Set(repeated)].join(', ')} is used twice`] : []),
    ...(step?.n > step?.of ? [`brief.step: n is ${step.n}, above of, which is ${step.of}`] : []),
    ...(model !== undefined && model !== MODELS[role] && modelReason === undefined
      ? [`brief.modelReason: ${model} is not the model of a ${role}, which is ${MODELS[role]}; say why in modelReason`] : []),
  ];
}

/**
 * `{ problems }`, every one at once, or `{ problems: [], brief, area, others, model }`: the brief as
 * kept, the area that leads, the other areas that the paths touch, and the model of the dispatch.
 * `map` is the map as read, and `tracked` the files that git knows: they tell a file from a folder.
 */
export function checkBrief(input, ctx) {
  const refuse = (errors) => ({ problems: errors.map((what) => ({ rule: 'brief', what })) });
  if (!isObject(input)) return refuse(['the brief must be a JSON object']);
  if (!ROLES.includes(input.role)) return refuse([`brief.role must be one of ${ROLES.join(', ')}`]);
  const optional = input.role === 'coder' ? [...OPTIONAL, 'step', 'fix', 'finding', 'investigation', 'cause'] : OPTIONAL;
  const { errors, value, bad } = objectOf(shapeOf(input.role, ctx, foldersOf(ctx.tracked)), optional)(input, 'brief');
  const lead = bad.includes('paths') ? { errors: [] } : leadArea(value, ctx.map, ctx.tracked);
  const all = [...errors, ...acrossFields(input, value, bad), ...lead.errors];
  if (all.length > 0) return refuse(all);
  return { problems: [], brief: { ...value, readFirst: value.readFirst ?? [] }, area: lead.area, others: lead.others, model: value.model ?? MODELS[value.role] };
}
