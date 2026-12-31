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

/** `{ missing, proposals }`: the personas that are not on disk or that a refresh asks for again, and the proposals that wait for a person to take them or not. */
export function personaStatus(root, ids, refresh = {}) {
  const slots = ids.flatMap((area) => ROLES.map((role) => ({ area, role })));
  const present = (text) => text !== null && text.trim() !== '';
  // A persona that a refresh asks for again is still to write, whatever is on disk.
  const missing = slots.filter(({ area, role }) => !present(readText(root, personaFile(area, role))) || (refresh[area] ?? []).includes(role));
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
 * stays, and the new text goes beside it as a proposal, whose hash is kept the same way, so that
 * a proposal that a person edited is never overwritten. Returns `{ written, kept, refusal, note }`.
 */
export function placePersona(root, written, { area, role, text }) {
  const key = `${area}/${role}`;
  const proposalKey = `${key}.proposed`;
  const proposalPath = join(root, proposalFile(area, role));
  const current = readText(root, personaFile(area, role));
  const proposal = readText(root, proposalFile(area, role));
  const proposalEdited = proposal !== null && proposalKey in written && hashOf(proposal) !== written[proposalKey];
  const ours = current === null || current.trim() === '' || current === text || (key in written && hashOf(current) === written[key]);
  const others = Object.fromEntries(Object.entries(written).filter(([name]) => name !== proposalKey));
  if (!ours) {
    if (proposalEdited) return { refusal: `${proposalFile(area, role)} was edited by hand, so the new text is not written over it: merge it or delete it, then send the persona again.` };
    writeText(proposalPath, text);
    return { written: { ...written, [proposalKey]: hashOf(text) }, kept: true };
  }
  writeText(join(root, personaFile(area, role)), text);
  if (proposalEdited) return { written: { ...written, [key]: hashOf(text) }, kept: false, note: `The proposal ${proposalFile(area, role)} was edited by hand, so it is kept: merge it or delete it.` };
  rmSync(proposalPath, { force: true });
  return { written: { ...others, [key]: hashOf(text) }, kept: false };
}
