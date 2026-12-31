import { randomBytes } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TrackerError } from './errors.mjs';

const SHAPE = /^[0-9a-f]{32}$/;

const readOrNull = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

// The file appears whole or not at all: it is written under another name, then linked, and a link never overwrites. Two commands at once end up with the first id.
function create(path) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}`;
  writeFileSync(temp, `${randomBytes(16).toString('hex')}\n`, { flag: 'wx' });
  try {
    linkSync(temp, path);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    unlinkSync(temp);
  }
}

/** A random id that names this computer in the lease holder. A hostname would change with the network, and a lease renewed by us would be refused. */
export function machineId({ home }) {
  const path = join(home, '.loopwright', 'tracker', 'machine-id');
  let text;
  try {
    text = readOrNull(path);
    if (text === null) {
      create(path);
      text = readOrNull(path);
    }
  } catch (error) {
    throw new TrackerError(`Cannot read or write ${path} (${error.code ?? error.message}). It holds the id that names this computer in leases: make the folder writable, then run the command again.`);
  }
  if (!SHAPE.test(String(text).trim())) {
    throw new TrackerError(`${path} is not a machine id (it should hold 32 hex digits). Delete the file to make a new one: a lease held under the old id then runs out by itself within 30 minutes.`);
  }
  return text.trim();
}
