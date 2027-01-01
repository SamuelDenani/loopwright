import { TrackerError } from './errors.mjs';

const TRUSTED = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const LINE = /^Mirror of agentask:([ts]-[A-Za-z0-9-]+)\. The status is on the board\.$/;

export const markerLine = (ref) => `Mirror of agentask:${ref}. The status is on the board.`;

// The ref in the last non-blank line of the body, when a trusted author wrote it; else null.
export function markerOf(issue) {
  if (!TRUSTED.includes(issue.author_association) || typeof issue.body !== 'string') return null;
  const last = issue.body.split('\n').map((l) => l.trim()).filter(Boolean).pop();
  return last?.match(LINE)?.[1] ?? null;
}

export const mirrorRefusal = (number, ref) => new TrackerError(`#${number} mirrors ${ref}. Use ${ref}.`, 1);
