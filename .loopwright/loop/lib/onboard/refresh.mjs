/** `loop onboard refresh <area>`: asks for the report, the check and the two personas of one area again, and loses nothing. */
import { gateIsPresent, readConfig } from '../gate.mjs';
import { readMap } from '../map.mjs';
import { describeNext, lockPath, progressOf, readState, syncPhases, today, writeState } from '../onboarding.mjs';
import { usage } from '../onboard-io.mjs';
import { ask } from '../refresh.mjs';
import { refused } from '../refusal.mjs';
import { standing } from '../standing.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Ask for one area again: its report, its check and its two personas. Nothing is lost, and the old report stays until the new one comes.';

const problem = (what) => refused([{ rule: 'refresh', what }]);

function apply({ root, now }, area) {
  const state = readState(root);
  if (state === null) return problem('onboarding was not started: run loop onboard start first');
  const map = readMap(root);
  const ids = (map?.areas ?? []).map(({ id }) => id);
  if (!ids.includes(area)) return problem(`no area "${area}"; the areas are ${ids.join(', ') || '(none yet)'}`);
  const gate = gateIsPresent(readConfig(root));
  const checked = Object.fromEntries(Object.entries(state.checked ?? {}).filter(([id]) => id !== area));
  const next = { ...ask(state, area), checked, phases: { ...state.phases } };
  syncPhases(next, progressOf(next, map, gate), today(now));
  writeState(root, next);
  return { code: 0, out: [`Asked for ${area} again: its report, its check and its two personas. The old report stays in map.yml until the new one replaces it.`, describeNext(standing(root, next, map, gate).next)].join('\n') };
}

export async function run(argv, ctx) {
  if (argv.length !== 1) return usage('loop onboard refresh: it takes one area, as in `loop onboard refresh checkout`.');
  return withLock(lockPath(ctx.root), () => apply(ctx, argv[0]));
}
