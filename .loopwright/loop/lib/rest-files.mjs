/** The files that `rest` covers, for a mapper that has no way to list them: the tracked files that no other area claims. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { matcher, ownerIndex } from './globs.mjs';
import { isVendored } from './languages.mjs';
import { readMap } from './map.mjs';
import { trackedFiles } from './tracked.mjs';

export const MAX_REST = 200;

const AGENTS = ['area-mapper', 'boundary-reviewer', 'coder', 'persona-writer', 'planner', 'reviewer', 'set-reviewer', 'sub-issue-reviewer'];
const SKILLS = ['babysit-pr', 'execute-issue', 'grill-rfc', 'onboard'];
/** The files of `.claude` that the installer copies. A host may have agents and skills of its own beside them. */
export const SHIPPED = [...AGENTS.map((name) => `.claude/agents/${name}.md`), ...SKILLS.map((name) => `.claude/skills/${name}/SKILL.md`)];
/** Folders and files that only the layer has, in a host. */
const LAYER = ['.loopwright/', '.githooks/', 'docs/loopwright/', '.github/ISSUE_TEMPLATE/', '.github/workflows/quality-gate.yml', 'setup.sh'];

const inLayer = (file) => SHIPPED.includes(file) || LAYER.some((part) => file === part || (part.endsWith('/') && file.startsWith(part)));
// shortcut: the repo where the layer is written is told by install.sh, which the installer never copies into a host.
const isAuthored = (root) => existsSync(join(root, 'install.sh'));

/** `{ files, total }`: `files` are the first `MAX_REST`, sorted. */
export function restOf(root, map = readMap(root)) {
  const ownerOf = ownerIndex((map?.areas ?? []).map(({ id, paths }) => [id, paths]));
  const offLimits = matcher((map?.offLimits ?? []).map(({ path }) => path));
  const authored = isAuthored(root);
  const files = trackedFiles(root).filter((file) => !isVendored(file) && ownerOf(file) === undefined && !offLimits(file) && (authored || !inLayer(file))).sort();
  return { files: files.slice(0, MAX_REST), total: files.length };
}
