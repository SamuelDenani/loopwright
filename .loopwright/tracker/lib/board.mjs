import { BoardDown, TrackerError } from './errors.mjs';
import { leaseRoutes } from './board-lease.mjs';
import { parseRef } from './refs.mjs';
import { safe } from './safe.mjs';
import { versionVerdict } from './agentistics-version.mjs';

export { safe };

/** The board answered and said no. It is a refusal to report, never one to force. */
export class BoardRefusal extends TrackerError {
  constructor(url, { status, reason, body }) {
    super(`Agentistics at ${url} refused this (HTTP ${status}: ${reason}). Nothing was forced: look at the card on the board, then try again.`, 1);
    Object.assign(this, { status, reason, body });
  }
}

const isText = (value) => typeof value === 'string' && value !== '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// An id that the board answers ends up in paths and in files, so it must be one that a reference may be: t-... or s-...
const isId = (prefix, id) => {
  try {
    return typeof id === 'string' && id.startsWith(prefix) && parseRef(id).tracker === 'agentask';
  } catch {
    return false;
  }
};
const isRecord = (v, prefix) => isObject(v) && isId(prefix, v.id) && isText(v.title) && isText(v.status);
const isCard = (v) => isRecord(v, 't-');
const isPiece = (v) => isRecord(v, 's-') && (v.blockedBy === undefined || (Array.isArray(v.blockedBy) && v.blockedBy.every((id) => isId('s-', id))));

function refusalReason(body) {
  if (!isObject(body)) return null;
  const named = [body.guard?.code, body.reason, body.error, body.message].find(isText);
  return named ?? (body.guard || body.ok === false ? 'refused' : null);
}

const WAY_OUT = {
  unreadable: 'Check that the address is Agentistics, or use --tracker github.',
  older: 'Update Agentistics, or use --tracker github.',
  newer: 'Update Loopwright, or use --tracker github.',
};

/** `current` is what the board says it is, so it is shown as data and never run. */
export function checkVersion(current) {
  const found = versionVerdict(current);
  if (found) throw new TrackerError(`${found.sentence} ${WAY_OUT[found.kind]}`);
}

const enc = encodeURIComponent;

// The nested answer of a card read: only the fields that are used are checked.
const isReadCard = (task) =>
  isObject(task) && isCard(task.task) && Array.isArray(task.subtasks) && task.subtasks.every(isPiece)
  && (task.sessions === undefined || Array.isArray(task.sessions))
  && (task.comments === undefined || (Array.isArray(task.comments) && task.comments.every((c) => isObject(c) && isText(c.id))));

const NEVER_SENT = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH'];
const strangeAnswer = 'its answer is not in the shape of the Agentistics board';

const errorsFor = (url) => ({
  down: (what) =>
    new BoardDown(`Cannot use the board at ${url}: ${what}. Start Agentistics or fix tracker.agentask.url in ~/.loopwright/config.yml, or use --tracker github for a new RFC.`, { url, why: what }),
  // A write that was sent and got no answer, or a 5xx, may have been done: asking the user to start another tracker would be wrong.
  unsure: (what) =>
    new BoardDown(`The board at ${url} did not complete this change (${what}). The change may have gone through: look at the board, then run the same command again.`, { url, why: what }),
});

function sender(url, doFetch, timeoutMs, { down, unsure }) {
  return async (method, path, body) => {
    const init = { method, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } };
    if (body !== undefined) Object.assign(init, { body: JSON.stringify(body), headers: { ...init.headers, 'content-type': 'application/json' } });
    try {
      const res = await doFetch(`${url}${path}`, init);
      return { status: res.status, text: await res.text() };
    } catch (error) {
      const code = error?.cause?.code;
      const timedOut = error?.name === 'TimeoutError';
      const what = timedOut ? `no answer within ${timeoutMs / 1000} seconds` : code === 'ECONNREFUSED' ? 'the connection was refused, so nothing is listening there' : `the connection failed (${safe(code ?? error?.message)})`;
      if (method !== 'GET' && (timedOut || !NEVER_SENT.includes(code))) throw unsure(what);
      throw down(what);
    }
  };
}

// One JSON request, and the three outcomes kept apart: the answer, a refusal of the board, or a board that cannot be used.
function transport(url, doFetch, timeoutMs) {
  const errors = errorsFor(url);
  const { down, unsure } = errors;
  const send = sender(url, doFetch, timeoutMs, errors);

  const parsed = (text, status) => {
    try {
      return JSON.parse(text);
    } catch {
      throw down(`it answered with something that is not JSON (HTTP ${status}), so this is not the board`);
    }
  };

  async function request(method, path, body) {
    const { status, text } = await send(method, path, body);
    if (status >= 300 && status < 400) throw down(`it answered with a redirect (HTTP ${status}), which is not followed`);
    if (status >= 500 && method !== 'GET') throw unsure(`it answered HTTP ${status}`);
    const json = parsed(text, status);
    if (status >= 200 && status < 300) {
      if (!isObject(json)) throw down(strangeAnswer);
      return json;
    }
    const reason = status < 500 ? refusalReason(json) : null;
    if (reason) throw new BoardRefusal(url, { status, reason, body: json });
    throw down(`it answered with HTTP ${status} and no reason`);
  }
  const need = (good, value) => {
    if (!good) throw down(strangeAnswer);
    return value;
  };
  return { request, need };
}

export function createBoard({ url: address, fetch: doFetch, timeoutMs = 10_000 }) {
  const { request, need } = transport(address.replace(/\/+$/, ''), doFetch, timeoutMs);
  const card = (ref) => `/api/tasks/${enc(ref)}`;
  const post = async (path, body) => {
    const answer = await request('POST', path, body);
    return need(answer.ok === true, answer);
  };

  return {
    version: async () => {
      const { current } = await request('GET', '/api/version');
      return need(isText(current), current);
    },
    async statuses() {
      const { statuses } = await request('GET', '/api/tasks/statuses');
      need(Array.isArray(statuses) && statuses.every((s) => isObject(s) && isText(s.id)), 0);
      return statuses.map((s) => ({ id: s.id, label: isText(s.label) ? s.label : s.id }));
    },
    async card(ref) {
      const { task } = await request('GET', card(ref));
      need(isReadCard(task), 0);
      return { card: task.task, pieces: task.subtasks, sessions: task.sessions ?? [], comments: task.comments ?? [] };
    },
    async createCard({ title, detail }) {
      const { task } = await request('POST', '/api/tasks', { title, detail });
      return need(isCard(task), task);
    },
    editCard: async (ref, { detail, labels }) => void (await post(card(ref), { detail, labels })),
    addPiece: async (ref, title) => {
      const { id } = await post(`${card(ref)}/subtasks`, { title });
      return need(isId('s-', id), id);
    },
    // Only these fields are ever sent: the board has others that must stay out of reach.
    editPiece: async (ref, id, { notes, blockedBy, status }) => void (await post(`${card(ref)}/subtasks`, { id, notes, blockedBy, status })),
    comment: async (ref, { author, body, subtaskId }) => {
      const { id } = await post(`${card(ref)}/comments`, { author, body, subtaskId });
      return need(isText(id), id);
    },
    editComment: async (ref, id, body) => void (await post(`${card(ref)}/comments`, { id, body })),
    ...leaseRoutes({ post, card, need, isText }),
  };
}
