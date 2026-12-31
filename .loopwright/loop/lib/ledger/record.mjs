/** Reading a ledger, and the one way to write to it: the check and the write under one lock. */
import { writeText } from '../files.mjs';
import { withLock } from '../lock.mjs';
import { append, readEvents } from './file.mjs';
import { stateOf } from './state.mjs';

/** `{ state, torn }` as the file is now. */
export function readLedger(file) {
  const { events, torn } = readEvents(file);
  return { state: stateOf(events), torn };
}

/**
 * Runs `decide(state)` with the ledger locked. It gives `{ problems }`, which writes nothing, or
 * `{ event, write?, notes? }`: the event is appended, after the file in `write` (`{ path, text }`) is in place.
 * Gives `{ problems, torn }` or `{ event, notes, torn }`.
 */
export function record(file, decide) {
  return withLock(`${file}.lock`, () => {
    const { state, torn } = readLedger(file);
    const made = decide(state);
    if (made.problems) return { problems: made.problems, torn };
    if (made.write) writeText(made.write.path, made.write.text);
    append(file, made.event);
    return { event: made.event, notes: made.notes ?? [], torn };
  });
}
