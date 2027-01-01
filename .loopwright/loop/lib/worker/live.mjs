/** Which workers are in a worktree: the ones that were started and have not been closed or ended. */
import { LIVE, dispatchOf, isOpen } from '../ledger/keys.mjs';

export { LIVE };

/** The ids of the other workers whose session is there in `cwd`, for a dispatch that is still open: one that came back has nothing more to do in it. */
export const othersIn = (state, id, cwd) => Object.entries(state.workers)
  .filter(([other, one]) => other !== id && LIVE.includes(one.state) && one.cwd === cwd && isOpen(dispatchOf(state, other) ?? { returned: true }))
  .map(([other]) => other);
