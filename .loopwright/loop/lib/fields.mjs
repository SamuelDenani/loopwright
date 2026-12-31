/**
 * Small checks for a JSON input that is read field by field. A check takes `(value, where)` and
 * gives `{ errors, value }`: every problem at once, and the value as it is kept.
 */
import { isObject, isSentence, unknownFields } from './shape.mjs';

const ok = (value) => ({ errors: [], value });
const no = (message) => ({ errors: [message], value: undefined });

export const text = (value, where) => (isSentence(value) ? ok(value.trim()) : no(`${where} must be text that says something`));
// The line breaks of the loop, defined once: whatever a reader or a renderer may take for the end of a line.
const BREAK_SET = '\\n\\v\\f\\r\\u0085\\u2028\\u2029';
const BREAK = new RegExp(`[${BREAK_SET}]`);
/** Every line break, a `\r\n` as one, for a text that is cut at them. */
export const BREAKS = new RegExp(`\\r\\n|[${BREAK_SET}]`, 'g');
/** One line, whatever the text had: each run of line breaks, and the spaces around it, is one space. */
export const oneLine = (text) => String(text).replace(new RegExp(`\\s*(?:\\r\\n|[${BREAK_SET}])+\\s*`, 'g'), ' ').trim();
/** What makes two lines the same finding or the same cause: the case, the spacing, the form of a letter, and a stop at the end do not. */
export const squash = (text) => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').replace(/[\s.,;:!?]+$/, '').trim();
const EDGE = new RegExp(`^[\\s${BREAK_SET}]+|[\\s${BREAK_SET}]+$`, 'g');
export const hasBreak = (text) => BREAK.test(text);
/** Text that is one line in whatever prints it: a break in it could start a part of the prompt. A break at its start or end is trimmed with the spaces. */
export const line = (value, where) => {
  const trimmed = typeof value === 'string' ? value.replace(EDGE, '') : value;
  return typeof trimmed === 'string' && hasBreak(trimmed) ? no(`${where} must be one line`) : text(trimmed, where);
};
const WORD = /[\p{L}\p{N}]/u;
/** A check that also needs a letter or a digit in what it keeps: "..." says nothing, and by `squash` it is every other such line. */
const withWords = (check) => (value, where) => {
  const found = check(value, where);
  return found.errors.length === 0 && !WORD.test(found.value) ? no(`${where} has no letter or digit: it says nothing`) : found;
};
export const statement = withWords(line);
export const words = withWords(text);
/** Text that may have lines, with the same line ending everywhere. */
export const lines = (value, where) => {
  const checked = text(value, where);
  return checked.errors.length > 0 ? checked : ok(checked.value.replace(/\r\n?/g, '\n'));
};
/** One line, or a list of at least one, none twice by `squash`. */
export function lineOrLines(value, where) {
  if (!Array.isArray(value)) return statement(value, where);
  const checked = listOf(statement, 1)(value, where);
  if (checked.errors.length > 0) return checked;
  const keys = checked.value.map(squash);
  const twice = [...new Set(checked.value.filter((_, at) => keys.indexOf(keys[at]) !== at))];
  return twice.length === 0 ? checked : { errors: [`${where}: ${twice.map((one) => `"${one}"`).join(', ')} is there twice`], value: undefined };
}
export const count = (value, where) => (Number.isInteger(value) && value > 0 ? ok(value) : no(`${where} must be a whole number above zero`));
export const flag = (value, where) => (typeof value === 'boolean' ? ok(value) : no(`${where} must be true or false`));
export const oneOf = (...options) => (value, where) => (options.includes(value) ? ok(value) : no(`${where} must be ${options.join(' or ')}`));

/** A list whose every item goes through `item`, with at least `min` of them. */
export function listOf(item, min = 0) {
  return (value, where) => {
    if (!Array.isArray(value)) return no(`${where} must be a list`);
    const results = value.map((one, at) => item(one, `${where}[${at}]`));
    const errors = results.flatMap((result) => result.errors);
    if (value.length < min) errors.push(`${where} needs at least ${min}`);
    return { errors, value: results.map((result) => result.value) };
  };
}

/**
 * A mapping with the fields of `shape` (`field => check`), each one needed unless it is in
 * `optional`. A field that is not in the shape is refused by name, so that a typo never passes in
 * silence. Also gives `bad`: the fields that have a problem.
 */
export function objectOf(shape, optional = []) {
  return (value, where) => {
    if (!isObject(value)) return { ...no(`${where} must be { ${Object.keys(shape).join(', ')} }`), bad: Object.keys(shape) };
    const errors = unknownFields(value, Object.keys(shape), where);
    const kept = {};
    const bad = [];
    for (const [field, check] of Object.entries(shape)) {
      const result = value[field] === undefined ? { errors: optional.includes(field) ? [] : [`${where}.${field} is missing`] } : check(value[field], `${where}.${field}`);
      if (result.errors.length > 0) bad.push(field);
      errors.push(...result.errors);
      if (result.value !== undefined) kept[field] = result.value;
    }
    return { errors, value: kept, bad };
  };
}
