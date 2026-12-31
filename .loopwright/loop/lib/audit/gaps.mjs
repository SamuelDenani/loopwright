/** The persona gaps that reviews named, as items of `loop audit --rfc`: each one is over when its persona was committed after the review. */
import { git } from '../ledger/git.mjs';
import { gapsOf } from '../ledger/persona-gaps.mjs';
import { quiet } from '../ledger/pr-body.mjs';
import { PERSONA } from '../ledger/settles.mjs';
import { readMap } from '../map.mjs';
import { ROLES, personaFile } from '../persona-files.mjs';
import { shown } from '../ledger/ids.mjs';

/** `{ last, dirty }` for the personas of an area: when one was last committed (ms), and whether one differs from its commit; or `{ unknown }` when this clone cannot tell. */
function personasOf(root, area) {
  const files = ROLES.map((role) => personaFile(area, role));
  // A shallow clone dates every file at its boundary commit, which says nothing of when it changed.
  if (git(root, ['rev-parse', '--is-shallow-repository']) !== 'false') return { unknown: true };
  const stamps = files.map((file) => git(root, ['log', '-1', '--format=%ct', '--', file]));
  if (stamps.includes(null)) return { unknown: true };
  return { last: Math.max(0, ...stamps.filter(Boolean).map((stamp) => Number(stamp) * 1000)), dirty: git(root, ['status', '--porcelain', '--', ...files]) !== '' };
}

const ruling = (rfc, task, area) => `a person records it with loop ledger ruling --rfc ${rfc} --input - and the body ${JSON.stringify({
  task, question: `Why is the persona of ${area} not refreshed?`, decision: '<what the author decided>', by: 'author', costIfWrong: '<what it costs if this is wrong>', settles: [`${PERSONA}${area}`],
})}`;

/** When the author last settled `persona:<area>` for a task, as `<task>/<area>` to a time in ms: it covers the gaps returned up to then, which is all that the author could have seen. */
function settledAt(state) {
  const at = new Map();
  for (const { by, task, settles = [], at: when } of state.rulings) {
    if (by !== 'author') continue;
    for (const one of settles.filter((entry) => entry.startsWith(PERSONA))) at.set(`${task}/${one.slice(PERSONA.length)}`, Math.max(at.get(`${task}/${one.slice(PERSONA.length)}`) ?? 0, Date.parse(when)));
  }
  return at;
}

/** `items` for the gaps of `state`. */
export function gapItems(state, rfc, root) {
  const known = (readMap(root)?.areas ?? []).map(({ id }) => id);
  const settled = settledAt(state);
  return gapsOf(state).filter(({ task, area, at }) => !(settled.get(`${task}/${area}`) >= Date.parse(at))).flatMap(({ area, what, dispatch, task, at }) => {
    const text = quiet(what.replace(/\s+/g, ' ').replace(/\.$/, ''));
    const where = `${dispatch} of ${shown(task)}`;
    if (!known.includes(area)) return [{ note: true, kind: 'persona-gap', area: quiet(area), what: `a review named a gap in the persona of an area that the map does not have (${text})` }];
    const own = personasOf(root, area);
    if (own.unknown) return [{ note: true, kind: 'persona-gap', area, what: `a review (${where}) named a gap in the persona (${text}), and this clone, a shallow clone or not a git repo, cannot tell whether the persona was committed since` }];
    if (own.last > Date.parse(at)) return [];
    return [{ kind: 'persona-gap', area, what: `the persona does not say: ${text} (found by the review ${where})${own.dirty ? ' (changed here, not committed)' : ''}`, fix: `loop onboard refresh ${area}, and commit the personas; or ${ruling(rfc, task, area)}` }];
  });
}
