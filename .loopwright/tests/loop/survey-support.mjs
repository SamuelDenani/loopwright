/** Shared by the survey tests: fixture repos, and the two checks every proposal must pass. */
import { expect } from 'vitest';
import { overlaps } from '../../loop/lib/globs.mjs';
import { survey } from '../../loop/lib/survey.mjs';
import { makeRepo } from './support.mjs';

/** `count` files named `<dir>/f1<ext>` ... `<dir>/f<count><ext>`, each holding some code. */
export function numbered(dir, count, ext, content = 'x = 1\n') {
  return Object.fromEntries(Array.from({ length: count }, (_, index) => [`${dir}/f${index + 1}${ext}`, content]));
}

/** Two areas of a proposal may not share a path, whatever the repo looks like. */
export function expectDisjoint(areas) {
  const claims = areas.flatMap(({ id, paths }) => paths.map((path) => ({ id, path })));
  for (const [index, one] of claims.entries()) {
    for (const other of claims.slice(index + 1)) {
      expect(overlaps(one.path, other.path), `${one.id} ${one.path} with ${other.id} ${other.path}`).toBe(false);
    }
  }
}

/** The survey of a repo made of `files`, after checking that its areas are disjoint. */
export function surveyOf(files) {
  const root = makeRepo(files);
  const result = survey(root);
  expectDisjoint(result.areas);
  return result;
}

export const byId = (result) => Object.fromEntries(result.areas.map((area) => [area.id, area]));
