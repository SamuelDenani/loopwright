/** The files that `rest` covers, for a mapper that has no way to list them: the tracked files that no other area claims. */
import { matcher, ownerIndex } from './globs.mjs';
import { readMap } from './map.mjs';
import { sourceView } from './survey.mjs';

export const MAX_REST = 200;

/** What loopwright vendored into a host, besides `.loopwright/` and `.claude/`, which the survey already leaves out. */
const LAYER = ['.githooks/', 'docs/loopwright/', '.github/ISSUE_TEMPLATE/', '.github/workflows/quality-gate.yml', 'setup.sh'];
const isLayer = (file) => LAYER.some((part) => file === part || (part.endsWith('/') && file.startsWith(part)));

/** `{ files, total }`: `files` are the first `MAX_REST`, sorted. */
export function restOf(root, map = readMap(root)) {
  const ownerOf = ownerIndex((map?.areas ?? []).map(({ id, paths }) => [id, paths]));
  const offLimits = matcher((map?.offLimits ?? []).map(({ path }) => path));
  const files = sourceView(root).files.filter((file) => ownerOf(file) === undefined && !offLimits(file) && !isLayer(file)).sort();
  return { files: files.slice(0, MAX_REST), total: files.length };
}
