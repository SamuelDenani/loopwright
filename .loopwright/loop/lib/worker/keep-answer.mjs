/**
 * Keeps an answer whole and once: written beside its name and linked onto it, as lib/lock.mjs does. A link fails when
 * the name exists, so a second answer never replaces the first, and nobody reads a file that is half written.
 */
import { linkSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';

/** True when `text` is now at `path`; false when something was there already, which stays as it is. Anything else throws. */
export function keepAnswer(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const partial = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(partial, text);
  try {
    linkSync(partial, path);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  } finally {
    unlinkSync(partial);
  }
}
