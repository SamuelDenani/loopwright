/** Which workers are in a worktree: the ones that were started and have not been closed or ended, answered or not. */

export const LIVE = ['opening', 'opened', 'asked'];

/** The ids of the other workers whose session is still there in `cwd`. */
export const othersIn = (state, id, cwd) => Object.entries(state.workers)
  .filter(([other, one]) => other !== id && LIVE.includes(one.state) && one.cwd === cwd)
  .map(([other]) => other);
