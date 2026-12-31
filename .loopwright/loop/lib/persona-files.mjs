/** Where a persona lives, what is on disk, and the part of it that a dispatch does not carry. */
import { createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { writeText } from './files.mjs';

export const ROLES = ['builder', 'reviewer'];
/** The builder's closing part, for a person who works directly, starts at this line and is cut from dispatches. */
export const DIRECT = '<!-- direct session -->';

export const personaFile = (area, role) => `.loopwright/personas/${area}/${role}.md`;
export const proposalFile = (area, role) => `.loopwright/personas/${area}/${role}.proposed.md`;
export const hashOf = (text) => createHash('sha256').update(text).digest('hex');

/** The text of a file of the repo, or null when it is missing or cannot be read: either way it is not there. */
export function readText(root, rel) {
  try {
    return readFileSync(join(root, rel), 'utf8');
  } catch {
    return null;
  }
}

export function withoutDirect(text) {
  const lines = text.split('\n');
  const at = lines.findIndex((line) => line.trim() === DIRECT);
  return at === -1 ? text : `${lines.slice(0, at).join('\n').trimEnd()}\n`;
}

/** `{ missing, proposals }`: the personas that are not on disk, and the proposals that wait for a person to take them or not. */
export function personaStatus(root, ids) {
  const slots = ids.flatMap((area) => ROLES.map((role) => ({ area, role })));
  const present = (text) => text !== null && text.trim() !== '';
  const missing = slots.filter(({ area, role }) => !present(readText(root, personaFile(area, role))));
  const proposals = slots
    .map((slot) => ({ ...slot, file: proposalFile(slot.area, slot.role) }))
    .filter(({ area, role, file }) => {
      const proposed = readText(root, file);
      return proposed !== null && proposed !== readText(root, personaFile(area, role));
    });
  return { missing, proposals };
}

/**
 * Puts a persona on disk. The file is the CLI's to replace while it is what the CLI last wrote
 * (its hash is in `written`), or is the very text, or is empty. Otherwise a person owns it: it
 * stays, and the new text goes beside it as a proposal. Returns `{ written, kept }`.
 */
export function placePersona(root, written, { area, role, text }) {
  const key = `${area}/${role}`;
  const current = readText(root, personaFile(area, role));
  const ours = current === null || current.trim() === '' || current === text || (key in written && hashOf(current) === written[key]);
  if (!ours) {
    writeText(join(root, proposalFile(area, role)), text);
    return { written, kept: true };
  }
  writeText(join(root, personaFile(area, role)), text);
  rmSync(join(root, proposalFile(area, role)), { force: true });
  return { written: { ...written, [key]: hashOf(text) }, kept: false };
}
