/** The ledger file: read from the top, and only ever appended to. */
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync } from 'node:fs';
import { dirname } from 'node:path';

export const TYPES = ['tasks', 'dispatch', 'return', 'ruling', 'force', 'merged', 'closed'];

const isEvent = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && TYPES.includes(value.type);

/**
 * `{ events, torn }`: every line that is an event, and `[{ line, text }]` for each one that is
 * not, which a crash in the middle of a write leaves. A torn line is skipped and never hidden.
 */
export function readEvents(file) {
  if (!existsSync(file)) return { events: [], torn: [] };
  const events = [];
  const torn = [];
  readFileSync(file, 'utf8').split('\n').forEach((text, at) => {
    if (text.trim() === '') return;
    const event = parse(text);
    if (isEvent(event)) events.push(event);
    else torn.push({ line: at + 1, text });
  });
  return { events, torn };
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function endsInNewline(file) {
  const fd = openSync(file, 'r');
  try {
    const { size } = fstatSync(fd);
    if (size === 0) return true;
    const last = Buffer.alloc(1);
    readSync(fd, last, 0, 1, size - 1);
    return last[0] === 0x0a;
  } finally {
    closeSync(fd);
  }
}

/** One line, written in one call. After a torn line it starts on a line of its own. */
export function append(file, event) {
  mkdirSync(dirname(file), { recursive: true });
  const lead = existsSync(file) && !endsInNewline(file) ? '\n' : '';
  appendFileSync(file, `${lead}${JSON.stringify(event)}\n`);
}
