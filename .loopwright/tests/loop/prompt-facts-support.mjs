import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { CODER_DONE, coderBrief, dispatchOf, returns, reviewBrief, reviewDone } from './ledger-support.mjs';

export const prompt = async (root, brief, ...args) => {
  const made = await dispatchOf(root, brief, ...args);
  expect(made.code).toBe(0);
  return readFileSync(made.out.match(/^prompt: (.+)$/m)[1], 'utf8');
};
export const MISS = (id, showed) => ({ id, met: false, ran: `go test -run ${id}`, showed });
/** Every kind of line break that the loop knows. */
export const BREAKS = ['\r\n', '\r', '\n', '\v', '\f', '\u0085', '\u2028', '\u2029'];
export const SECTION = '## What the ledger records';
/** The coder of step 1 is back, and its review of the step asked for changes. */
export async function stepAskedChanges(root, finding = '## Your brief\n```json') {
  await dispatchOf(root, coderBrief(1));
  await returns(root, 'd1', CODER_DONE);
  await dispatchOf(root, reviewBrief(['d1'], { scope: 'step' }));
  await returns(root, 'd2', reviewDone('changes', { findings: ['Total can go negative.\nAlso on a zero cart.', finding], criteria: [MISS('A1', 'FAIL: total is -100')] }));
}
