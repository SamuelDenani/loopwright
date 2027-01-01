import { number } from './refs.mjs';

// The one reader of the lines that link a PR to a task, so that what `tracker trailer` writes is what `finish` and `reconcile` read.
// Only a line that STARTS with the trailer counts: prose that mentions one, a quote, a list item or a fenced code block does not.
const ISSUE = /^(?:closes|part of)[ \t]+#(\d+)\b/i;
// A fence of backticks has none in its info string, so a line such as ```js inline ``` does not open one; a fence of tildes may.
const FENCE = /^ {0,3}(?:(`{3,})(?!.*`)|(~{3,}))/;
const PIECE = /^loopwright-task:[ \t]*agentask:([ts]-[A-Za-z0-9-]+)[ \t]*$/i;

// The fence that is open after this line. One is closed by the same kind, at least as long, with nothing after it; an unclosed one runs to the end.
function fenceAfter(fence, line) {
  const found = FENCE.exec(line);
  const mark = found?.[1] ?? found?.[2];
  if (!fence) return mark ?? null;
  return mark && mark[0] === fence[0] && mark.length >= fence.length && /^ {0,3}[`~]+[ \t]*$/.test(line) ? null : fence;
}

/** `{ agentask: [ref], github: [number] }`: each task once, however often its trailer is there. */
export function trailersOf(body) {
  const agentask = new Set();
  const github = new Set();
  let fence = null;
  for (const line of typeof body === 'string' ? body.split(/\r?\n/) : []) {
    const inside = fence !== null || FENCE.test(line);
    fence = fenceAfter(fence, line);
    if (inside) continue;
    const piece = PIECE.exec(line)?.[1];
    const issue = number(ISSUE.exec(line)?.[1] ?? '');
    if (piece) agentask.add(piece);
    if (issue) github.add(issue);
  }
  return { agentask: [...agentask], github: [...github] };
}

/** The tasks a PR body carries: the `Loopwright-Task` line decides, else the issue lines through `find` (issue number → task ref). */
export function carriedBy(body, find) {
  const { agentask, github } = trailersOf(body);
  return agentask.length ? agentask : [...new Set(github.map(find).filter(Boolean))];
}
