import { TrackerError } from './errors.mjs';

// `12` or `#12` is a GitHub issue; `t-...` and `s-...` are a card and a piece of one on the board.
export function parseRef(text) {
  const issue = /^#?(\d+)$/.exec(text);
  if (issue) return { tracker: 'github', ref: issue[1] };
  if (/^[ts]-[A-Za-z0-9-]+$/.test(text)) return { tracker: 'agentask', ref: text };
  throw new TrackerError(`"${text}" is not a reference. Use an issue number (12 or #12), or a card or piece id (t-... or s-...).`);
}
