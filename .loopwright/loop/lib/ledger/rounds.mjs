/** The rounds of a task, as `settle` lists them: every dispatch, and among them the fix rounds. */

const isDone = ({ role, outcome }) => role === 'coder' && outcome === 'done';

/** A fix round is a coder that came back done on a step that already had one, or on a `fix`. */
export const fixRoundsOf = (rounds) => rounds.filter((one, at) => isDone(one) && (one.key === 'fix' || rounds.slice(0, at).some((before) => isDone(before) && before.key === one.key))).length;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** `4 dispatches, 1 fix round`. */
export const roundsText = (rounds) => `${plural(rounds.length, 'dispatch', 'dispatches')}, ${plural(fixRoundsOf(rounds), 'fix round', 'fix rounds')}`;
