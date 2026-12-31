/** An onboarded shop whose map has a rule and a relation that point at lines, for the tests of `loop audit`. */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { onboard, report, reportOf } from './onboard-support.mjs';
import { PASSING, check, sendAll, withTests } from './personas-support.mjs';
import { callLoop, git } from './support.mjs';

export const RULE = { rule: 'A total is returned as it was.', evidence: 'src/checkout/place.ts:4' };
export const RELATION = { to: 'catalog', type: 'imports', detail: 'Prices.', evidence: 'src/checkout/totals.ts:1' };

/** Every area mapped, checked and with its two personas, and a rule and a relation in checkout. */
export async function audited(files = {}) {
  const root = await withTests(PASSING, files);
  await report(root, reportOf('checkout', { test: PASSING.checkout, rules: [RULE], relations: [RELATION] }));
  git(root, 'add', '-A');
  await check(root);
  await sendAll(root);
  await expectComplete(root);
  return root;
}

const expectComplete = async (root) => {
  if ((await onboard(root, ['status'])).code !== 0) throw new Error('the shop is not onboarded');
};

export const audit = (root, ...args) => callLoop(['audit', ...args], { root });
export const lines = (result) => result.out.split('\n');
export const rewrite = (root, file, change) => writeFileSync(join(root, file), change(readFileSync(join(root, file), 'utf8')));
export const remove = (root, file) => rmSync(join(root, file));
