/**
 * Who is who. The person's names come first and stay as given; every blank takes the next
 * unused name of a built-in list, in the order coordinator, then the builder and the reviewer of
 * each area, `rest` last, so that the same input always gives the same names. All are different
 * whatever the case or the accents, and nobody who already has a name is ever renamed.
 */
import { hasBreak } from './fields.mjs';
import { REST } from './map.mjs';

export const MAX_NAME = 40;
const ROLES = ['builder', 'reviewer'];
// Short first names from several languages. Nobody famous, so that no name carries a person.
const BUILT_IN = [
  'Akira', 'Inês', 'Tomas', 'Lena', 'Kofi', 'Mira', 'Yusuf', 'Elsa', 'Ravi', 'Sofia', 'Jonas', 'Amara',
  'Hugo', 'Leila', 'Mateo', 'Freya', 'Kenji', 'Zainab', 'Anselm', 'Noor', 'Bruno', 'Ilse', 'Tariq', 'Maren',
  'Davi', 'Sanna', 'Oskar', 'Priya', 'Luca', 'Nia', 'Emre', 'Greta', 'Joaquim', 'Aiko', 'Stefan', 'Imani',
  'Viktor', 'Camila', 'Hana', 'Dmitri', 'Rosa', 'Takeshi', 'Esra', 'Zoë', 'Pavel', 'Adaeze', 'Soren', 'Malia',
];
const MARKUP = /[<>`*_~#[\]|\\]/;

export const foldName = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().toLowerCase();

/** The k-th name: the list, then the list again with a number, so that it never ends. */
const candidate = (k) => (k < BUILT_IN.length ? BUILT_IN[k] : `${BUILT_IN[k % BUILT_IN.length]} ${Math.floor(k / BUILT_IN.length) + 1}`);

const given = (wanted, existing) => [wanted, existing].map((name) => (typeof name === 'string' ? name.trim() : '')).find(Boolean) ?? '';

/** The slots in the order that they are filled, each with the name it has now (or ''). */
function slotsOf(map, input) {
  const areas = [...(map.areas ?? [])].sort((a, b) => (a.id === REST) - (b.id === REST));
  const own = areas.flatMap(({ id, names }) => ROLES.map((role) => ({
    id, role, where: `names.areas.${id}.${role}`, name: given(input.areas?.[id]?.[role], names?.[role]),
  })));
  return [{ where: 'names.coordinator', name: given(input.coordinator, map.coordinator) }, ...own];
}

function shapeError({ where, name }) {
  if (name === '') return null;
  if ([...name].length > MAX_NAME) return `${where}: "${name}" is longer than ${MAX_NAME} characters`;
  if (hasBreak(name) || /\p{Cc}/u.test(name)) return `${where}: a name is one line`;
  return MARKUP.test(name) ? `${where}: "${name}" has markup in it; a name is plain text` : null;
}

function repeats(slots) {
  const seen = new Map();
  return slots.filter(({ name }) => name !== '').flatMap(({ where, name }) => {
    const first = seen.get(foldName(name));
    seen.set(foldName(name), first ?? where);
    return first ? [`${where}: "${name}" is the name of ${first} too; every name must be different, whatever the case or the accents`] : [];
  });
}

/**
 * `{ problems, value }`. `map` is the plain map (what it already has is kept), `input` is
 * `{ coordinator, areas: { <id>: { builder, reviewer } } }`, as far as the person gave it.
 */
export function resolveNames(map, input) {
  const slots = slotsOf(map, input);
  const errors = [...slots.map(shapeError).filter(Boolean), ...repeats(slots)];
  if (errors.length > 0) return { problems: errors.map((what) => ({ rule: 'names', what })) };
  const used = new Set(slots.map(({ name }) => foldName(name)));
  let k = 0;
  for (const slot of slots.filter(({ name }) => name === '')) {
    while (used.has(foldName(candidate(k)))) k += 1;
    slot.name = candidate(k);
    used.add(foldName(slot.name));
  }
  const [coordinator, ...own] = slots;
  const areas = {};
  for (const { id, role, name } of own) (areas[id] ??= {})[role] = name;
  return { problems: [], value: { coordinator: coordinator.name, areas } };
}
