// A command that writes to the board: the queue is replayed first, and a change that cannot reach a board that is down waits in the queue.
import { BoardDown } from './errors.mjs';
import { what } from './queue.mjs';

const queuedLines = (entry, down) => [
  `queued: ${what(entry)}, the board at ${down.url} is not answering (${down.why})`,
  'It is replayed, in order, by the next command that writes to the board.',
  ...(entry.command === 'comment' && entry.args.replace === undefined ? ['The comment has no id to print yet: it gets one when it is posted.'] : []),
];

// What the command does, or the line that says it was queued. `down` is the error of a board that is already known to be down.
async function attempt({ adapter, entry, input, act }, down) {
  if (!down) {
    try {
      return await (entry ? adapter.apply(entry) : act(adapter, input));
    } catch (error) {
      if (!entry || !(error instanceof BoardDown)) throw error;
      down = error;
    }
  }
  if (!entry || !(down instanceof BoardDown)) throw down;
  await adapter.append(entry);
  return queuedLines(entry, down).join('\n');
}

/** What the replay did comes after the command's own lines, whichever way the command ends: the first line is read as an id. */
export async function withReport(report, work) {
  const more = report.length ? `\n\n${report.join('\n')}` : '';
  try {
    return `${await work()}${more}`;
  } catch (error) {
    error.message += more;
    throw error;
  }
}

/** Resolves what GitHub and the checkout say first, then replays what waits, then does the command or queues it. */
export async function runOnBoard({ adapter, name, queued, input, act }) {
  const entry = queued ? await adapter.resolve(name, input.ref, input) : null;
  const { report, stopped } = await adapter.replay();
  return withReport(report, () => attempt({ adapter, entry, input, act }, stopped));
}
