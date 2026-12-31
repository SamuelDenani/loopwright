/** Where this command's ledger is, and what a command says about the lines that it skipped. */
import { ledgerFile, repoKey } from './where.mjs';

/** `{ file, home, key, rfc }`, or `{ problems }`. */
export function place(ctx, rfc) {
  const key = repoKey(ctx.root);
  if (key.problems) return key;
  return { file: ledgerFile(ctx.home, key, rfc), home: ctx.home, key, rfc };
}

/** One line for each line of the file that was skipped. */
export const notes = (torn) => torn.map(({ line }) => `NOTE ledger: line ${line} is torn and was skipped`);
