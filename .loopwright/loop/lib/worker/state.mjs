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

// A path that the shell takes as one word stays as it is; any other is quoted, so a line copied whole works.
const quoted = (path) => (/^[\w./@:+-]+$/.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`);

/** The command to run in `dir`, from any folder: it goes there first. */
export const commandIn = (dir, command, { dispatch, rfc }) => `cd ${quoted(dir)} && node .loopwright/loop/cli.mjs ${command.replaceAll('<d>', dispatch).replaceAll('<n>', rfc)}`;

/** The states of a worker that no wait can change: the leader does what the line says. */
export const STANDING = ['opening', 'waiting', 'returned'];

/**
 * The line that tells the leader what to do about `state`: the words first, then the command, so the command is what
 * is copied. `root` is where the leader runs `worker` commands, `cwd` the worktree of the worker, where `ledger return`
 * has to run. `asked`: it was already asked once.
 */
export function nextStep(state, { dispatch, rfc, session, root, cwd, asked = false }) {
  const at = (command) => commandIn(root, command, { dispatch, rfc });
  const end = at('worker end <d> --rfc <n>');
  const answer = `${cwd}/.loopwright/run/${dispatch}/answer.md`;
  const steps = {
    answered: `record it in its worktree, where the ledger checks it: ${commandIn(cwd, `ledger return --dispatch <d> --input ${quoted(answer)} --rfc <n>`, { dispatch, rfc })}`,
    working: `keep waiting: ${at('worker wait --rfc <n>')}`,
    unknown: `Agentistics could not be read, so this is not counted as dead; look again later: ${at('worker status --rfc <n>')}`,
    'needs-person': `tell the person that session ${session} waits for an approval in its window, and never answer for the person`,
    silent: asked
      ? `silent twice, so it is ended: ${end}`
      : `ask once for the answer, then send the message it prints to session ${session}: ${at('worker ask <d> --rfc <n>')}`,
    ended: `it is gone without an answer: ${end}`,
    lost: `Agentistics lost track of it, and this first confirms with agentop that it is not running: ${end}`,
    opening: `its start was not confirmed, so open it again, and never make the dispatch again (it looks for its session first): ${commandIn(cwd, 'worker open <d> --rfc <n>', { dispatch, rfc })}`,
    waiting: `it waits for room, so open it again later, and never make the dispatch again: ${commandIn(cwd, 'worker open <d> --rfc <n>', { dispatch, rfc })}`,
    returned: `it came back and its worker is not closed: ${at('worker close <d> --rfc <n>')}`,
  };
  return steps[state];
}
