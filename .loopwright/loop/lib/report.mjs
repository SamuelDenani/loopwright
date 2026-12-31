/** The report of one area, as an agent sends it. Every problem at once, and `saw` filled in by the CLI. */
import { checkEvidence, symlinkIn } from './evidence.mjs';
import { isObject, isSentence, unknownFields } from './shape.mjs';

const RELATION_TYPES = ['imports', 'published-by', 'consumes', 'exposed-by', 'shares-infra'];
const FIELDS = ['area', 'does', 'stack', 'entry', 'rules', 'relations', 'test', 'contradicts'];

const texts = (value, where) => {
  if (value === undefined) return { errors: [], value: [] };
  if (!Array.isArray(value) || !value.every(isSentence)) return { errors: [`${where} must be a list of text`], value: [] };
  return { errors: [], value: value.map((item) => item.trim()) };
};

/** Each item of `value` through `one(item, where)`, which gives `{ errors, value }`. */
function each(value, where, one) {
  if (value === undefined) return { errors: [], value: [] };
  if (!Array.isArray(value)) return { errors: [`${where} must be a list`], value: [] };
  const results = value.map((item, index) => one(item, `${where}[${index}]`));
  return { errors: results.flatMap((result) => result.errors), value: results.map((result) => result.value) };
}

function withEvidence(item, where, fields, ctx) {
  if (!isObject(item)) return { errors: [`${where} must be { ${fields.join(', ')} }`] };
  const errors = unknownFields(item, [...fields, 'evidence'], where);
  for (const field of fields) if (!isSentence(item[field])) errors.push(`${where}: ${field} is missing`);
  if (item.evidence === undefined) return { errors: [...errors, `${where}: evidence is missing`] };
  const { saw, error } = checkEvidence(ctx.root, ctx.tracked, item.evidence);
  return { errors: error ? [...errors, `${where}: ${error}`] : errors, saw };
}

function rule(item, where, ctx) {
  const { errors, saw } = withEvidence(item, where, ['rule'], ctx);
  return { errors, value: { rule: item?.rule, evidence: item?.evidence, saw } };
}

function relation(item, where, ctx) {
  const { errors, saw } = withEvidence(item, where, ['to', 'type', 'detail'], ctx);
  if (isObject(item)) {
    if (isSentence(item.to) && !ctx.ids.includes(item.to)) errors.push(`${where}: unknown area "${item.to}"; the areas are ${ctx.ids.join(', ')}`);
    else if (item.to === ctx.area) errors.push(`${where}: an area cannot relate to itself`);
    if (isSentence(item.type) && !RELATION_TYPES.includes(item.type)) errors.push(`${where}: type "${item.type}" is none of ${RELATION_TYPES.join(', ')}`);
  }
  return { errors, value: { to: item?.to, type: item?.type, detail: item?.detail, evidence: item?.evidence, saw } };
}

function entry(path, ctx) {
  if (!ctx.tracked.has(path)) return { errors: [`entry ${JSON.stringify(path)} is not tracked`] };
  const link = symlinkIn(ctx.root, path);
  return link ? { errors: [`entry "${path}" goes through a symlink (${link})`] } : { errors: [], value: path };
}

function test(value) {
  if (value === undefined || value === null) return { errors: [], value: null };
  if (!isObject(value)) return { errors: ['test must be { "run", "needs" } or null'], value: null };
  const errors = unknownFields(value, ['run', 'needs'], 'test');
  if (!isSentence(value.run)) errors.push('test: run is missing');
  if (value.needs !== undefined && typeof value.needs !== 'string') errors.push('test: needs must be text');
  return { errors, value: { run: value.run, needs: value.needs ?? '' } };
}

/** `{ problems, area, fields, contradicts }`. `ids` are the areas that exist, `tracked` a Set of the files that git tracks. */
export function checkReport(input, { root, ids, tracked }) {
  const refuse = (errors) => ({ problems: errors.map((what) => ({ rule: 'map', what })) });
  if (!isObject(input)) return refuse(['the report must be a JSON object']);
  const errors = unknownFields(input, FIELDS, 'the report');
  if (!ids.includes(input.area)) errors.push(`unknown area ${JSON.stringify(input.area)}; the areas are ${ids.join(', ')}`);
  if (!isSentence(input.does)) errors.push('does must say what the area does');
  const ctx = { root, tracked, ids, area: input.area };
  const parts = {
    stack: texts(input.stack, 'stack'),
    entries: each(input.entry, 'entry', (path) => entry(path, ctx)),
    rules: each(input.rules, 'rules', (item, where) => rule(item, where, ctx)),
    relations: each(input.relations, 'relations', (item, where) => relation(item, where, ctx)),
    test: test(input.test),
    contradicts: texts(input.contradicts, 'contradicts'),
  };
  errors.push(...Object.values(parts).flatMap((part) => part.errors));
  if (errors.length > 0) return refuse(errors);
  const fields = { does: input.does.trim(), stack: parts.stack.value, entry: parts.entries.value, rules: parts.rules.value, relations: parts.relations.value, test: parts.test.value };
  return { problems: [], area: input.area, fields, contradicts: parts.contradicts.value };
}

/**
 * The report of a scan of one area for references to `to`, a new area: `{ area, relations }`, and
 * every relation points to `to`. Nothing else of the area can come in this way. `{ problems, area, relations }`.
 */
export function checkLinks(input, { root, ids, tracked, to }) {
  const refuse = (errors) => ({ problems: errors.map((what) => ({ rule: 'map', what })) });
  if (!isObject(input)) return refuse(['the report must be a JSON object { "area", "relations" }']);
  const errors = unknownFields(input, ['area', 'relations'], 'the report');
  if (!ids.includes(to)) errors.push(`no area "${to}"; the areas are ${ids.join(', ')}`);
  if (!ids.includes(input.area)) errors.push(`unknown area ${JSON.stringify(input.area)}; the areas are ${ids.join(', ')}`);
  else if (input.area === to) errors.push(`${to} is the area that the relations point to: send the others`);
  if (!Array.isArray(input.relations)) errors.push('relations must be a list; an empty one says that nothing refers to it');
  const found = each(input.relations, 'relations', (item, where) => relation(item, where, { root, tracked, ids, area: input.area }));
  const elsewhere = found.value.flatMap((one, at) => (one.to !== to && isSentence(one.to) && ids.includes(one.to) ? [`relations[${at}]: only relations to ${to} are taken here, and this one is to ${one.to}`] : []));
  errors.push(...found.errors, ...elsewhere);
  return errors.length > 0 ? refuse(errors) : { problems: [], area: input.area, relations: found.value };
}
