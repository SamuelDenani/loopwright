/** `loop onboard add <path> [--id <id>]`: a new area. It is asked for like a refreshed one, and nobody is renamed. */
import { claudeProblem, writeAreas } from '../claude-areas.mjs';
import { ID } from '../confirm-areas.mjs';
import { gateIsPresent, readConfig } from '../gate.mjs';
import { matcher, normalise, overlaps } from '../globs.mjs';
import { idsFor } from '../areas.mjs';
import { REST } from '../map.mjs';
import { openMap, setAnswer } from '../map-doc.mjs';
import { nameNewAreas } from '../name-new-areas.mjs';
import { lockPath, readState } from '../onboarding.mjs';
import { save } from '../onboard-save.mjs';
import { takeFlag, usage } from '../onboard-io.mjs';
import { ask } from '../refresh.mjs';
import { refused } from '../refusal.mjs';
import { trackedFiles } from '../tracked.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Add an area for a new path, with --id to name it. It is asked for like a refreshed one, and nobody is renamed.';

const problem = (what) => refused([{ rule: 'add', what }]);

/** `{ path }` as it is written for an area, or `{ error }`. */
function pathOf(raw) {
  try {
    return { path: normalise(raw) };
  } catch (error) {
    return { error: error.message };
  }
}

/** What is wrong with the new area: its path, its id, what it overlaps. */
function problemsOf({ id, path }, areas, root) {
  if (id === REST) return [`id "${REST}" is taken: it is where the files that no area covers go`];
  if (!ID.test(id)) return [`id ${JSON.stringify(id)} must be lower-case letters, digits and -`];
  if (areas.some((area) => area.id === id)) return [`id "${id}" is already an area; --id gives this one another`];
  const clashes = areas.flatMap((area) => area.paths.filter((other) => overlaps(other, path)).map((other) => `${area.id} (${other}) and ${id} (${path}) overlap: a file belongs to one area`));
  if (clashes.length > 0) return clashes;
  return trackedFiles(root).some(matcher([path])) ? [] : [`${path}: no tracked file matches it`];
}

const whoOf = (answers, id) => {
  const who = answers.names?.areas?.[id];
  return who ? ` Its names: ${who.builder} builds, ${who.reviewer} reviews.` : '';
};

function apply({ root, now }, raw, given) {
  const state = readState(root);
  if (state === null) return problem('onboarding was not started: run loop onboard start first');
  if (!state.answers.areas) return problem('the areas are not confirmed yet: run loop onboard answer areas first');
  const claude = claudeProblem(root);
  if (claude) return problem(claude);
  const { path, error } = pathOf(raw);
  if (error) return problem(error);
  const doc = openMap(root);
  const areas = (doc.toJS().areas ?? []).filter(({ id }) => id !== REST).map(({ id, paths }) => ({ id, paths }));
  const id = given ?? idsFor([path.replace(/\/?\*\*$/, '')])[0];
  const found = problemsOf({ id, path }, areas, root);
  if (found.length > 0) return refused(found.map((what) => ({ rule: 'add', what })));
  const confirmed = { ...state.answers.areas, areas: [...areas, { id, paths: [path] }] };
  setAnswer(doc, 'areas', confirmed, { shared: [] });
  const named = nameNewAreas(doc, state, { ...state.answers, areas: confirmed });
  if (named.problems) return refused(named.problems);
  const gate = gateIsPresent(readConfig(root));
  const { progress, line } = save(root, { state: ask(state, id), answers: named.answers, doc, gate, now });
  if (named.answers.names) writeAreas(root, doc.toJS());
  const others = progress.areas.all.filter((one) => one !== id);
  const scan = `The others gain only their relations to ${id}: look in each of ${others.join(', ')} for references to it, and send what you find with loop onboard map --links ${id} --input <file|->.`;
  return { code: 0, out: [`Added the area ${id} (${path}).${whoOf(named.answers, id)}`, scan, line].join('\n') };
}

export async function run(argv, ctx) {
  const { rest, value } = takeFlag(argv, '--id');
  if (rest.length !== 1 || (argv.includes('--id') && value === undefined)) return usage('loop onboard add: it takes one path, as in `loop onboard add src/billing/**`, and --id <id> to name the area.');
  return withLock(lockPath(ctx.root), () => apply(ctx, rest[0], value));
}
