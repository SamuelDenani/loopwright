import { TrackerError } from './errors.mjs';

const OLDEST = [2, 273, 0];
const NEXT_MAJOR = [3, 0, 0];

/** The board answered and said no. It is a refusal to report, never one to force. */
export class BoardRefusal extends TrackerError {
  constructor(url, { status, reason, body }) {
    super(`Agentistics at ${url} refused this (HTTP ${status}: ${reason}). Nothing was forced: look at the card on the board, then try again.`, 1);
    Object.assign(this, { status, reason, body });
  }
}

const isText = (value) => typeof value === 'string' && value !== '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCard = (v) => isObject(v) && isText(v.id) && isText(v.title) && isText(v.status);
const isPiece = (v) => isCard(v) && (v.blockedBy === undefined || (Array.isArray(v.blockedBy) && v.blockedBy.every(isText)));

function refusalReason(body) {
  if (!isObject(body)) return null;
  const named = [body.guard?.code, body.reason, body.error, body.message].find(isText);
  return named ?? (body.guard || body.ok === false ? 'refused' : null);
}

const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const safe = (text) => String(text).slice(0, 40).replace(/[^ -~]/g, '?');

/** `current` is what the board says it is, so it is shown as data and never run. */
export function checkVersion(current) {
  const range = `from ${OLDEST.join('.')} up to, not including, ${NEXT_MAJOR.join('.')}`;
  const parts = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(current))?.slice(1).map(Number);
  if (!parts) throw new TrackerError(`Cannot read the Agentistics version ("${safe(current)}"). This Loopwright supports ${range}. Check that the address is Agentistics, or use --tracker github.`);
  if (compare(parts, OLDEST) < 0) throw new TrackerError(`Agentistics ${safe(current)} is older than this Loopwright supports (${range}). Update Agentistics, or use --tracker github.`);
  if (compare(parts, NEXT_MAJOR) >= 0) throw new TrackerError(`Agentistics ${safe(current)} is newer than this Loopwright supports (${range}). Update Loopwright, or use --tracker github.`);
}

const enc = encodeURIComponent;

const strangeAnswer = 'its answer is not in the shape of the Agentistics board';

// One JSON request, and the three outcomes kept apart: the answer, a refusal of the board, or a board that cannot be used.
function transport(url, doFetch, timeoutMs) {
  const down = (what) =>
    new TrackerError(`Cannot use the board at ${url}: ${what}. Start Agentistics or fix tracker.agentask.url in ~/.loopwright/config.yml, or use --tracker github for a new RFC.`, 3);

  async function send(method, path, body) {
    const init = { method, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } };
    if (body !== undefined) Object.assign(init, { body: JSON.stringify(body), headers: { ...init.headers, 'content-type': 'application/json' } });
    try {
      const res = await doFetch(`${url}${path}`, init);
      return { status: res.status, text: await res.text() };
    } catch (error) {
      if (error?.name === 'TimeoutError') throw down(`no answer within ${timeoutMs / 1000} seconds`);
      const code = error?.cause?.code;
      throw down(code === 'ECONNREFUSED' ? 'the connection was refused, so nothing is listening there' : `the connection failed (${safe(code ?? error?.message)})`);
    }
  }

  async function request(method, path, body) {
    const { status, text } = await send(method, path, body);
    if (status >= 300 && status < 400) throw down(`it answered with a redirect (HTTP ${status}), which is not followed`);
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      throw down(`it answered with something that is not JSON (HTTP ${status}), so this is not the board`);
    }
    if (status >= 200 && status < 300) {
      if (!isObject(json)) throw down(strangeAnswer);
      return json;
    }
    const reason = status < 500 ? refusalReason(json) : null;
    if (reason) throw new BoardRefusal(url, { status, reason, body: json });
    throw down(`it answered with HTTP ${status} and no reason`);
  }
  return { request, down };
}

export function createBoard({ url: address, fetch: doFetch, timeoutMs = 10_000 }) {
  const { request, down } = transport(address.replace(/\/+$/, ''), doFetch, timeoutMs);
  const need = (good, value) => {
    if (!good) throw down(strangeAnswer);
    return value;
  };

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
      need(isObject(task) && isCard(task.task) && Array.isArray(task.subtasks) && task.subtasks.every(isPiece), 0);
      need(task.sessions === undefined || Array.isArray(task.sessions), 0);
      return { card: task.task, pieces: task.subtasks, sessions: task.sessions ?? [] };
    },
    async createCard({ title, detail }) {
      const { task } = await request('POST', '/api/tasks', { title, detail });
      return need(isCard(task), task);
    },
    editCard: async (ref, { detail, labels }) => void (await post(card(ref), { detail, labels })),
    addPiece: async (ref, title) => {
      const { id } = await post(`${card(ref)}/subtasks`, { title });
      return need(isText(id), id);
    },
    // Only these fields are ever sent: the board has others that must stay out of reach.
    editPiece: async (ref, id, { notes, blockedBy, status }) => void (await post(`${card(ref)}/subtasks`, { id, notes, blockedBy, status })),
    comment: async (ref, { author, body, subtaskId }) => (await post(`${card(ref)}/comments`, { author, body, subtaskId })).id,
  };
}
