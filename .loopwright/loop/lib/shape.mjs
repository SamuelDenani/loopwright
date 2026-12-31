/** What every check of an input needs: the kinds of value, and a typo that must not vanish in silence. */
export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isSentence = (value) => typeof value === 'string' && value.trim() !== '';

/** One message for each field that is not in `allowed`. */
export function unknownFields(value, allowed, where) {
  return Object.keys(value)
    .filter((field) => !allowed.includes(field))
    .map((field) => (field === 'saw' ? `${where}: saw is filled in by the CLI from the file, do not send it` : `${where}: unknown field "${field}"`));
}
