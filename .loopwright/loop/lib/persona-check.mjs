/** The check of one persona report, `{ area, role, body }`: every problem at once, before anything is written. */
import { symlinkIn } from './evidence.mjs';
import { DIRECT, ROLES, personaFile } from './persona-files.mjs';
import { pathProblems } from './persona-paths.mjs';
import { isObject, unknownFields } from './shape.mjs';

export const MAX_LINES = 80;

function directProblems(role, lines) {
  const count = lines.filter((line) => line.trim() === DIRECT).length;
  if (role === 'builder' && count !== 1) return [`a builder has one line "${DIRECT}", where the part for a person who works directly starts, and this has ${count === 0 ? 'none' : count}`];
  return role === 'reviewer' && count > 0 ? [`a reviewer has no direct session part: take out the line "${DIRECT}"`] : [];
}

const PLACEHOLDER = /<(?:path|line)>/g;

/** A shape that was copied and not filled in. */
const placeholderProblems = (body) => [...new Set(body.match(PLACEHOLDER) ?? [])].map((found) => `it still holds the placeholder ${found}: write the real path and line, or take the sentence out`);

function textProblems(body, { name, role }, ctx) {
  const lines = body.split('\n');
  const first = lines[0];
  const opening = `You are ${name}`;
  const named = first.startsWith(opening) && !/^\p{L}/u.test(first.slice(opening.length));
  return [
    ...(first.trim() === '---' ? ['it starts with front matter; a persona is plain Markdown'] : []),
    ...(named ? [] : [`the first line must start with "${opening}", the name that map.yml gives, and go on with something that is not a letter`]),
    ...(lines.length > MAX_LINES ? [`it has ${lines.length} lines; the most is ${MAX_LINES}, the part for direct sessions included`] : []),
    ...directProblems(role, lines),
    ...placeholderProblems(body),
    ...pathProblems(body, ctx),
  ];
}

/** The problems of what was said about the area, the role and the body, before the text is read. */
function inputProblems(input, map) {
  const ids = map.areas.map(({ id }) => id);
  const errors = unknownFields(input, ['area', 'role', 'body'], 'the persona');
  const area = map.areas.find(({ id }) => id === input.area);
  if (!area) errors.push(`unknown area ${JSON.stringify(input.area)}; the areas are ${ids.join(', ')}`);
  else if (!area.does) errors.push(`${area.id} has no report yet: map it first (loop onboard map)`);
  if (!ROLES.includes(input.role)) errors.push(`role ${JSON.stringify(input.role)} must be builder or reviewer`);
  if (typeof input.body !== 'string') errors.push('body must be text');
  else if (input.body.trim() === '') errors.push('the body is empty');
  if (area && ROLES.includes(input.role) && !area.names?.[input.role]) errors.push(`no name for the ${input.role} of ${area.id} in map.yml: answer the names first`);
  return { errors, area };
}

/** `{ problems, area, role, text, name }`; `map` is the plain map and `tracked` the files that git tracks. */
export function checkPersona(input, { root, map, tracked }) {
  const refuse = (errors) => ({ problems: errors.map((what) => ({ rule: 'personas', what })) });
  if (!isObject(input)) return refuse(['the persona must be a JSON object { "area", "role", "body" }']);
  const { errors, area } = inputProblems(input, map);
  if (errors.length > 0) return refuse(errors);
  const name = area.names[input.role];
  const text = `${input.body.replace(/\r\n?/g, '\n').trimEnd()}\n`;
  const link = symlinkIn(root, personaFile(area.id, input.role));
  const found = [...textProblems(text.trimEnd(), { name, role: input.role }, { root, tracked }), ...(link ? [`${link} is a symlink, and a persona is not written through one`] : [])];
  return found.length > 0 ? refuse(found) : { problems: [], area: area.id, role: input.role, text, name };
}
