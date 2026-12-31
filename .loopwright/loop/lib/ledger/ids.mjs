/**
 * The ids of the ledger. An RFC is a whole number or `t-<hex>`, a task a whole number or `s-<hex>`. A whole number
 * written as text ("61", as `tracker show` prints it) is kept as the number, so that a ledger that exists reads as before.
 */
const WHOLE = /^[1-9]\d*$/;
const CARD = /^t-[0-9a-f]+$/;
const PIECE = /^s-[0-9a-f]+$/;

const readAs = (other) => (value) => {
  if (Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value !== 'string') return undefined;
  if (WHOLE.test(value)) return Number(value);
  return other.test(value) ? value : undefined;
};

/** The RFC that `value` names, or undefined. */
export const readRfc = readAs(CARD);
/** The task that `value` names, or undefined. */
export const readTask = readAs(PIECE);

/** Whether `value` is a task id as the ledger keeps it: no text of a number. */
export const isTask = (value) => Number.isInteger(value) || (typeof value === 'string' && PIECE.test(value));

/** `#61` for a number, an id of the board as it is. */
export const shown = (id) => (typeof id === 'number' ? `#${id}` : id);

/** The numbers first, in order, then the others. */
export const sortIds = (ids) => [...ids].sort((a, b) => (typeof a === typeof b ? (a < b ? -1 : Number(a > b)) : (typeof a === 'number' ? -1 : 1)));

/** A field check for a task id, as `fields.mjs` has them. */
export function taskField(value, where) {
  const id = readTask(value);
  return id === undefined
    ? { errors: [`${where} must be a whole number above zero, or s- and hex digits, as the tracker prints it`], value: undefined }
    : { errors: [], value: id };
}
