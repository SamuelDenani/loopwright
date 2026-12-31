import { linkSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

/**
 * Makes a file that appears whole or not at all: written under another name, then linked, and a link never overwrites.
 * A process killed half way, or a write that fails, leaves nothing at `path`. Answers false when something is there already.
 */
export function createWhole(path, text) {
  const temp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}`;
  try {
    writeFileSync(temp, text, { flag: 'wx', mode: 0o600 });
    linkSync(temp, path);
    return true;
  } catch (error) {
    if (error.code !== 'EEXIST' || error.syscall !== 'link') throw error;
    return false;
  } finally {
    rmSync(temp, { force: true });
  }
}
