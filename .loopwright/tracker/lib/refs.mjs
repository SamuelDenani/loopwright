import { TrackerError } from './errors.mjs';

// A positive whole number without leading zeros: 007 is 7, and 0 is nothing.
export const number = (text) => /^0*([1-9]\d*)$/.exec(text)?.[1];

// `12` or `#12` is a GitHub issue; `t-...` and `s-...` are a card and a piece of one on the board.
export function parseRef(text) {
  const issue = number(text.replace(/^#/, ''));
  if (issue) return { tracker: 'github', ref: issue };
  if (/^[ts]-[A-Za-z0-9-]+$/.test(text)) return { tracker: 'agentask', ref: text };
  throw new TrackerError(`"${text}" is not a reference. Use an issue number (12 or #12), or a card or piece id (t-... or s-...).`);
}
