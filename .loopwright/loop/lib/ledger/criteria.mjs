/** What a review says of the criteria: whether it answered those of its brief, and which of a task's criteria the reviews answer. */
import { problem } from './checks.mjs';

const says = (what) => problem('return', what);

/** The answer of a dispatch that came back done: its criteria, or none for work that is not a review. */
export const givenBy = (dispatch) => (dispatch.returned?.answer.outcome === 'done' ? dispatch.returned.answer.criteria ?? [] : []);

/**
 * What is wrong with the criteria of a review that is being given back: one that its brief names
 * and that has no answer, whatever the verdict, one that the brief does not name, and one twice.
 */
export function answeredProblems(dispatch, answer) {
  if (dispatch.role !== 'reviewer' || answer.outcome !== 'done') return [];
  const own = dispatch.criteria;
  const given = answer.criteria.map(({ id }) => id);
  return [
    ...own.filter((id) => !given.includes(id)).map((id) => says(`criterion ${id} has no answer: the brief of ${dispatch.id} has ${own.join(', ')}, and a review answers every one of them, whatever its verdict`)),
    ...[...new Set(given.filter((id) => !own.includes(id)))].map((id) => says(`criterion ${id} is answered, and it is not in the brief of ${dispatch.id}, which has ${own.join(', ')}`)),
    ...[...new Set(given.filter((id, at) => given.indexOf(id) !== at))].map((id) => says(`criterion ${id} is answered twice`)),
  ];
}
