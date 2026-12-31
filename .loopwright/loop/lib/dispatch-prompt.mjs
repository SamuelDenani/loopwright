/**
 * What `loop brief` and `loop ledger dispatch` share: whether a prompt can be built in this repo at
 * all, and the prompt of a brief with the facts that came with it. Nothing here writes a file.
 */
import { checkBrief, personaRole, promptOf } from './brief.mjs';
import { scanFences, unclosedMessage } from './fences.mjs';
import { gateIsPresent, readConfig } from './gate.mjs';
import { readMap } from './map.mjs';
import { describeNext, readState } from './onboarding.mjs';
import { personaFile } from './persona-files.mjs';
import { personaText } from './personas.mjs';
import { standing } from './standing.mjs';
import { knownFiles } from './tracked.mjs';
import { run as commands } from '../commands/commands.mjs';
import { run as shortcuts } from '../commands/shortcuts.mjs';

const ONBOARD = 'run /onboard first';
const problem = (what) => ({ problems: [{ rule: 'brief', what }] });

/** `{ map }`, or `{ error }` when no persona can be known yet. */
export function ground(root) {
  const map = readMap(root);
  if (map === null) return { error: `there is no .loopwright/map.yml: ${ONBOARD}` };
  const { complete, next } = standing(root, readState(root), map, gateIsPresent(readConfig(root)));
  return complete ? { map } : { error: `onboarding is not complete, so no persona is known: ${ONBOARD}. ${describeNext(next)}` };
}

/**
 * `{ problems }`, or `{ prompt, build, checked, persona }`: the prompt, `build(ledger)` which makes it again with what a
 * ledger knows, what `checkBrief` found (brief, area, others, model) and the persona it opens with (`{ area, role, name, hash }`).
 */
export function assemble(ctx, map, input) {
  const { root } = ctx;
  const checked = checkBrief(input, { map, tracked: knownFiles(root) });
  if (checked.problems.length > 0) return { problems: checked.problems };
  const role = personaRole(checked.brief.role);
  const found = personaText(root, checked.area, role);
  if (found.error) return problem(found.error);
  const { unclosed } = scanFences(found.text);
  if (unclosed !== null) return problem(`${personaFile(checked.area, role)} has ${unclosedMessage(unclosed)}`);
  const parts = { ...checked, map, persona: found.text, name: found.name, commands: commands([], ctx).out, shortcuts: shortcuts([], ctx).out };
  const build = (ledger) => promptOf({ ...parts, ledger });
  return { prompt: build([]), build, checked, persona: { area: checked.area, role, name: found.name, hash: found.hash } };
}
