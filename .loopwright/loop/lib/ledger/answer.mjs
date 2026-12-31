/** What an agent sent back, read with the role of the dispatch that it answers. */
import { readAnswer } from '../outcome.mjs';

/**
 * `{ problems, value }`. A verdict sent to a dispatch that is not a review is refused in words that
 * say so, and not as a field that the answer of a coder does not have.
 */
export function readReturn(message, role, id) {
  const read = readAnswer(message, role);
  if (read.problems.length === 0 || role === 'reviewer' || readAnswer(message, 'reviewer').problems.length > 0) return read;
  const what = `a verdict is not the answer of a ${role}: ${id} is the dispatch that wrote the work, and the work is judged by a reviewer dispatch of its own that names it in reviews`;
  return { problems: [{ rule: 'return', what }] };
}
