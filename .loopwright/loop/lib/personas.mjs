/**
 * What the personas give to the tasks that dispatch work: who a list of paths belongs to, and
 * the text of a persona as a dispatch carries it (`\n` line endings only).
 */
import { hashOf, personaFile, readText, ROLES, withoutDirect } from './persona-files.mjs';
import { normalise, ownerIndex } from './globs.mjs';
import { readMap, REST } from './map.mjs';

const WHOLE = '**';

/** Who owns what a path stands for: the owner of each tracked file under a folder, or of the folder itself when none is tracked. */
function owned(path, owner, tracked) {
  if (path !== WHOLE && !path.endsWith(`/${WHOLE}`)) return [owner(path)];
  const dir = path.slice(0, -WHOLE.length);
  const under = tracked.filter((file) => file.startsWith(dir)).map(owner);
  return under.length > 0 ? under : [owner(`${dir}_`)];
}

/**
 * `{ area, others, tie }` for a list of paths of a brief, each a file or `dir/**`. Each path votes
 * once. An exact file votes for its owner, even if the file is not there yet; `dir/**` for the
 * area that owns most of the tracked files under it, or for the owner of the folder when none is
 * tracked. When a path's own best areas are level, it gives one vote to each of them, so that a
 * tie inside a path is a tie, and the total decides. The area with most votes is `area`; every
 * other area that a path touches is in `others`. A tie for first place gives `tie` (in the order
 * of the map) and `area: null`. With no paths nobody has a vote: `area: null` and nothing else,
 * which is not `rest`: a brief with no paths has no owner, and the caller refuses it.
 * Throws, naming the path, for a path that is not a file or `dir/**`.
 */
export function whoOwns(map, paths, tracked) {
  const index = ownerIndex(map.areas.map(({ id, paths: own }) => [id, own]));
  const owner = (file) => index(file) ?? REST;
  const order = [...map.areas.map(({ id }) => id), REST].filter((id, at, all) => all.indexOf(id) === at);
  const votes = new Map();
  const touched = new Set();
  for (const raw of paths) {
    const counts = new Map();
    for (const id of owned(normalise(raw), owner, tracked)) counts.set(id, (counts.get(id) ?? 0) + 1);
    const most = Math.max(...counts.values());
    for (const id of order.filter((one) => counts.get(one) === most)) votes.set(id, (votes.get(id) ?? 0) + 1);
    for (const id of counts.keys()) touched.add(id);
  }
  const top = Math.max(0, ...votes.values());
  const leaders = order.filter((id) => top > 0 && votes.get(id) === top);
  return {
    area: leaders.length === 1 ? leaders[0] : null,
    others: order.filter((id) => touched.has(id) && !leaders.includes(id)),
    tie: leaders.length > 1 ? leaders : [],
  };
}

/**
 * `{ text, name, hash }` of a persona: the file without the builder's part for direct sessions,
 * the name that map.yml gives it, and the hash of the file as it is on disk. Or `{ error }`.
 */
export function personaText(root, area, role) {
  const map = readMap(root);
  const ids = (map?.areas ?? []).map(({ id }) => id);
  if (!ids.includes(area)) return { error: `no area "${area}" in map.yml; the areas are ${ids.join(', ')}` };
  if (!ROLES.includes(role)) return { error: `a persona is a builder or reviewer, not "${role}"` };
  const file = readText(root, personaFile(area, role));
  if (file === null || file.trim() === '') return { error: `${personaFile(area, role)} is missing or cannot be read: run loop onboard personas for ${area}, ${role}` };
  const name = map.areas.find(({ id }) => id === area).names?.[role];
  return { text: withoutDirect(file.replace(/\r\n?/g, '\n')), name, hash: hashOf(file) };
}
