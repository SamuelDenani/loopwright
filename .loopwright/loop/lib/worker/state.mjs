/**
 * What a worker is, from what is known of it, and what the leader does about each. Pure: the answer file, the row of
 * the session list, whether that list could be read, and the times, all given. A list that could not be read says
 * nothing about the worker, so it is never `ended`.
 */
const GRACE_MS = 60_000;
// The statuses of a row that say whether the session runs. Any other (`unregistered`, `external`, `unavailable`, a new one) says nothing.
const KNOWN = new Set(['running', 'exited', 'closed', 'lost']);
const GONE = new Set(['exited', 'closed']);

// A number, an ISO string or a Date; NaN for anything that is none of them.
const ms = (time) => (time === null || time === undefined ? Number.NaN : new Date(time).getTime());

const BY_ACTIVITY = { working: 'working', 'waiting-approval': 'needs-person' };

/** `working` for a minute after it was opened or asked, since the turn has not started to show; `silent` after. */
function waiting(openedAt, askedAt, now) {
  const since = Math.max(ms(openedAt), ms(askedAt ?? openedAt));
  const waited = ms(now) - since;
  // A time that cannot be read says nothing: it is not a reason to disturb the worker, nor to call it silent.
  if (Number.isNaN(waited)) return 'unknown';
  return waited < GRACE_MS ? 'working' : 'silent';
}

const cannotSay = (listRead, row) => !listRead || (row && !KNOWN.has(row.status));
const isGone = (row) => !row || GONE.has(row.status) || row.activity === 'exited';

/** One of `answered`, `unknown`, `ended`, `lost`, `needs-person`, `working`, `silent`. */
export function workerState({ answered, row, listRead, openedAt, askedAt, now }) {
  if (answered) return 'answered';
  if (cannotSay(listRead, row)) return 'unknown';
  if (isGone(row)) return 'ended';
  if (row.status === 'lost') return 'lost';
  if (row.activity === 'waiting') return waiting(openedAt, askedAt, now);
  return BY_ACTIVITY[row.activity] ?? 'unknown';
}

const run = (command, { dispatch, rfc }) => `node .loopwright/loop/cli.mjs ${command.replaceAll('<d>', dispatch).replaceAll('<n>', rfc)}`;

/** The line that tells the leader what to do about `state`, as the command to run. `asked`: it was already asked once. */
export function nextStep(state, { dispatch, rfc, session, asked = false }) {
  const ids = { dispatch, rfc };
  const end = run('worker end <d> --rfc <n>', ids);
  const steps = {
    answered: `verify it, then record it: ${run('ledger return --dispatch <d> --input .loopwright/run/<d>/answer.md', ids)}`,
    working: `wait: ${run('worker wait --rfc <n>', ids)}`,
    unknown: `Agentistics could not be read, so this is not counted as dead: ${run('worker status --rfc <n>', ids)} again later`,
    'needs-person': `tell the person that session ${session} waits for an approval in its window, and never answer for the person`,
    silent: asked
      ? `silent twice, so it is ended: ${end}`
      : `ask once for the answer: ${run('worker ask <d> --rfc <n>', ids)}, then send the message it prints to session ${session}`,
    ended: `it is gone without an answer: ${end}`,
    lost: `Agentistics lost track of it: ${end}, which first confirms with agentop that it is not running`,
  };
  return steps[state];
}
