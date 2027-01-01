/** The arguments of the commands that name a dispatch and an RFC. The id is a dispatch id and nothing else: it becomes part of a path. */
import { parseArgs } from 'node:util';
import { readRfc } from '../ledger/ids.mjs';

const DISPATCH = /^d\d+$/;

/** `{ id, rfc, values }`, or undefined for anything else. `options` are the flags of the command besides `--rfc`; `rfc: false` is for a command that reads it elsewhere. */
export function parseWorker(argv, options = {}, { rfc = true } = {}) {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: { rfc: { type: 'string' }, ...options }, strict: true, allowPositionals: true });
    const named = readRfc(values.rfc);
    const id = positionals[0];
    const wanted = id === undefined ? 0 : 1;
    return positionals.length === wanted && (id === undefined || DISPATCH.test(id)) && (!rfc || named !== undefined) ? { id, rfc: named, values } : undefined;
  } catch {
    return undefined;
  }
}
