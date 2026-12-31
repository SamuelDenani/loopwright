/** A test command that changed after the personas were written: the builder is the one that tells it, so its text is the one that is read. Runs of white space count as one, so that a wrapped command is the same command. */
import { personaFile, readText } from './persona-files.mjs';

const folded = (text) => text.replace(/\s+/g, ' ').trim();

/** The areas whose builder does not hold, as it is written, the `run` of the map. */
export function staleAreas(root, map) {
  return (map?.areas ?? []).flatMap(({ id, test }) => {
    if (!test?.run) return [];
    const text = readText(root, personaFile(id, 'builder'));
    return typeof text !== 'string' || folded(text).includes(folded(test.run)) ? [] : [{ id, run: test.run }];
  });
}

/** One note for each of them. */
export const staleCommands = (root, map) => staleAreas(root, map).map(({ id, run }) => `The builder of ${id} does not hold the test command of the map (${run}). Check its persona.`);
