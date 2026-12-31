/** The files that `rest` covers, for a mapper that has no way to list them: the tracked files that no other area claims. */
import { readConfig } from './gate.mjs';
import { matcher, ownerIndex } from './globs.mjs';
import { isVendored } from './languages.mjs';
import { readMap } from './map.mjs';
import { trackedFiles } from './tracked.mjs';

export const MAX_REST = 200;

const AGENTS = ['area-mapper', 'boundary-reviewer', 'coder', 'investigator', 'persona-writer', 'planner', 'reviewer', 'set-reviewer', 'sub-issue-reviewer'];
const SKILLS = ['babysit-pr', 'execute-issue', 'grill-rfc', 'onboard'];
/** The files of `.claude` that the installer copies. A host may have agents and skills of its own beside them. */
export const SHIPPED = [...AGENTS.map((name) => `.claude/agents/${name}.md`), ...SKILLS.map((name) => `.claude/skills/${name}/SKILL.md`)];
/** Folders that only the layer has, in a host. A host may have a `setup.sh`, hooks or workflows of its own. */
const LAYER = ['.loopwright/', 'docs/loopwright/'];

const inLayer = (file) => SHIPPED.includes(file) || LAYER.some((folder) => file.startsWith(folder));
/** The layer is written here when the gate's roots name a folder inside it: the same signal as the survey's. */
const isAuthored = (root) => (readConfig(root).sources.roots ?? []).some((folder) => folder.startsWith('.loopwright/'));

/** `{ files, total }`: `files` are the first `MAX_REST`, sorted. */
export function restOf(root, map = readMap(root)) {
  const ownerOf = ownerIndex((map?.areas ?? []).map(({ id, paths }) => [id, paths]));
  const offLimits = matcher((map?.offLimits ?? []).map(({ path }) => path));
  const authored = isAuthored(root);
  const files = trackedFiles(root).filter((file) => !isVendored(file) && ownerOf(file) === undefined && !offLimits(file) && (authored || !inLayer(file))).sort();
  return { files: files.slice(0, MAX_REST), total: files.length };
}
