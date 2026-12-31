/** `loop onboard start`: the survey is done, and onboarding has a place to keep its answers. */
import { gateIsPresent, readConfig } from '../gate.mjs';
import { readMap } from '../map.mjs';
import { describeNext, lockPath, nextStep, progressOf, readState, today, writeState } from '../onboarding.mjs';
import { withLock } from '../lock.mjs';
import { refused } from '../refusal.mjs';
import { survey } from '../survey.mjs';

export const summary = 'Start onboarding: record the survey as done. Safe to run again, it keeps every answer.';

export async function run(_argv, { root, now }) {
  // The survey is recomputed whenever it is needed, so nothing of it is kept; running it here says that the repo can be read.
  const { areas } = survey(root);
  const gate = gateIsPresent(readConfig(root));
  return withLock(lockPath(root), () => {
    const state = readState(root);
    const map = readMap(root);
    if (!state && (map?.areas ?? []).length > 0) {
      return refused([{ rule: 'start', what: 'onboarding.yml is missing but map.yml already has areas. Bring onboarding.yml back from git, or delete map.yml to begin again.' }]);
    }
    const progress = progressOf(state, map, gate);
    if (state) return { code: 0, out: `Onboarding is already started (since ${state.phases.survey}): nothing changed, every answer is kept.\n${describeNext(nextStep(state, progress, gate))}` };
    const fresh = { phases: { survey: today(now) }, answers: {}, written: {} };
    writeState(root, fresh);
    const line = describeNext(nextStep(fresh, progressOf(fresh, null, gate), gate));
    return { code: 0, out: `Survey done: the repo can be read, and ${areas.length} area${areas.length === 1 ? '' : 's'} would be proposed (loop survey shows them).\n${line}` };
  });
}
