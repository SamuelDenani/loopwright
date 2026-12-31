import { number } from './refs.mjs';

// The one reader of the lines that link a PR to a task, so that what `tracker trailer` writes is what `finish` and `reconcile` read.
// Only a line that STARTS with the trailer counts: prose that mentions one, a quote or a list item does not.
const ISSUE = /^(?:closes|part of)[ \t]+#(\d+)\b/i;
const PIECE = /^loopwright-task:[ \t]*agentask:([ts]-[A-Za-z0-9-]+)[ \t]*$/i;

/** `{ agentask: [ref], github: [number] }`: each task once, however often its trailer is there. */
export function trailersOf(body) {
  const agentask = new Set();
  const github = new Set();
  for (const line of typeof body === 'string' ? body.split(/\r?\n/) : []) {
    const piece = PIECE.exec(line)?.[1];
    const issue = number(ISSUE.exec(line)?.[1] ?? '');
    if (piece) agentask.add(piece);
    if (issue) github.add(issue);
  }
  return { agentask: [...agentask], github: [...github] };
}
