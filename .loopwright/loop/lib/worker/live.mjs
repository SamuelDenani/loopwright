/** Which workers are in a worktree: the ones that were started and have not been closed or ended. */
import { dispatchOf, isOpen } from '../ledger/keys.mjs';

export const LIVE = ['opening', 'opened', 'asked'];

/** The ids of the other open workers whose worktree is `cwd`. */
export function othersIn(state, id, cwd) {
  return Object.entries(state.workers)
    .filter(([other, one]) => other !== id && LIVE.includes(one.state) && one.cwd === cwd && isOpen(dispatchOf(state, other) ?? { returned: true }))
    .map(([other]) => other);
}
