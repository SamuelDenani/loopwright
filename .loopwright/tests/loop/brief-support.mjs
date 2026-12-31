/** Shared by the tests of the brief and of the answer: a map and a brief that break no rule, and an onboarded repo to dispatch in. */
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callLoop, writeFiles } from './support.mjs';
import { answerAll, onboard, report, reportOf, shop } from './onboard-support.mjs';
import { sendAll } from './personas-support.mjs';

export const MAP = {
  never: ['A paid order is never charged twice.'],
  offLimits: [{ path: 'src/generated/**', why: 'generated from the API schema' }],
  areas: [
    {
      id: 'checkout', paths: ['src/checkout/**', 'tests/checkout/**'], does: 'Turns a full cart into a paid order.',
      rules: [{ rule: 'Money is integer cents.', evidence: 'src/checkout/place.ts:1' }],
      relations: [{ to: 'catalog', type: 'consumes', detail: 'Prices come from it.', evidence: 'src/checkout/totals.ts:1' }],
    },
    { id: 'catalog', paths: ['src/catalog/**'], does: 'Lists what the shop sells.', rules: [{ rule: 'A price is never negative.', evidence: 'src/catalog/price.ts:1' }] },
    { id: 'rest', paths: [] },
  ],
};
export const TRACKED = ['src/checkout/place.ts', 'src/checkout/totals.ts', 'src/catalog/list.ts', 'src/catalog/price.ts', 'src/catalog/more.ts', 'tests/checkout/place.test.ts', 'README.md'];

const CRITERION = { id: 'A1', action: 'Pay with a gift card', effect: 'The total drops by its value', check: 'A test pays with one' };
const COMMON = { task: 61, title: 'Accept a gift card as payment', paths: ['src/checkout/place.ts', 'src/checkout/totals.ts'], criteria: [CRITERION], outside: ['Issuing cards.'], done: 'A1 proven, one commit.' };
const OF_ROLE = {
  coder: { step: { n: 2, of: 3, text: 'Take the card off the total.' } },
  reviewer: { reviews: ['coder, step 2 of #61'], diff: 'git diff main...task/61' },
};

/** A brief for `role` that breaks no rule; `extra` is laid over it. */
export const briefOf = (role, extra = {}) => ({ role, ...COMMON, ...OF_ROLE[role], ...extra });

export const problemsOf = ({ problems }) => problems.map(({ what }) => what);

let template;

/** A shop whose onboarding is complete: rules and a relation in the map, and every persona on disk. Built once and copied. */
export async function onboarded(extra = {}) {
  template ??= (async () => {
    const root = shop();
    await answerAll(root);
    const checkout = { rules: MAP.areas[0].rules, relations: MAP.areas[0].relations, test: { run: 'true' } };
    await report(root, reportOf('checkout', checkout));
    await report(root, reportOf('catalog', { rules: MAP.areas[1].rules, test: { run: 'true' } }));
    await report(root, reportOf('rest', { test: { run: 'true' } }));
    await sendAll(root);
    await onboard(root, ['check']);
    return root;
  })();
  const root = mkdtempSync(join(tmpdir(), 'lw-dispatch-'));
  cpSync(await template, root, { recursive: true });
  writeFiles(root, extra);
  return root;
}

export const dispatch = (root, input, ...args) => callLoop(['brief', '--input', '-', ...args], { root, stdin: JSON.stringify(input) });
export const answerWith = (root, message, ...args) => callLoop(['answer', ...args, '--input', '-'], { root, stdin: message });
