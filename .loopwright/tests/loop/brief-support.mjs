/** Shared by the tests of the brief and of the answer: a map and a brief that break no rule, and an onboarded repo to dispatch in. */
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { checkBrief, promptOf } from '../../loop/lib/brief.mjs';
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
    {
      id: 'catalog', paths: ['src/catalog/**'], does: 'Lists what the shop sells.',
      rules: [{ rule: 'A price is never negative.', evidence: 'src/catalog/price.ts:1' }],
      relations: [{ to: 'checkout', type: 'published-by', detail: 'Orders are listed by it.', evidence: 'src/catalog/list.ts:1' }],
    },
    { id: 'rest', paths: [] },
  ],
};
export const TRACKED = ['src/checkout/place.ts', 'src/checkout/totals.ts', 'src/catalog/list.ts', 'src/catalog/price.ts', 'src/catalog/more.ts', 'src/generated/api.ts', 'tests/checkout/place.test.ts', 'README.md', 'go.mod', 'Docs/Guide.md'];

const CRITERION = { id: 'A1', action: 'Pay with a gift card', effect: 'The total drops by its value', check: 'A test pays with one' };
const COMMON = { task: 61, title: 'Accept a gift card as payment', paths: ['src/checkout/place.ts', 'src/checkout/totals.ts'], criteria: [CRITERION], outside: ['Issuing cards.'], done: 'A1 proven, one commit.' };
const OF_ROLE = {
  coder: { step: { n: 2, of: 3, text: 'Take the card off the total.' } },
  reviewer: { reviews: ['coder, step 2 of #61'], diff: 'git diff main...task/61', scope: 'step' },
  investigator: { symptom: 'A cart of 1000 cents is charged 1000 with a card of 400.' },
};

/** A brief for `role` that breaks no rule; `extra` is laid over it. */
export const briefOf = (role, extra = {}) => ({ role, ...COMMON, ...OF_ROLE[role], ...extra });

export const problemsOf = ({ problems }) => problems.map(({ what }) => what);

/** `value` without the field `key`. */
export const without = (value, key) => Object.fromEntries(Object.entries(value).filter(([field]) => field !== key));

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

export const PERSONA = 'You are Vera, the builder of checkout.\nIt starts in src/checkout/place.ts:1.\n';
export const TWO_AREAS = ['src/checkout/place.ts', 'src/checkout/totals.ts', 'src/catalog/list.ts'];

/** The prompt of a brief that breaks no rule, from the pieces that the commands read from the repo. */
export function promptFor(role, extra = {}, { map = MAP, persona = PERSONA, commands = 'COMMANDS', shortcuts = 'SHORTCUTS' } = {}) {
  const input = { ...briefOf(role, { paths: TWO_AREAS, readFirst: ['README.md'] }), ...extra };
  const checked = checkBrief(input, { map, tracked: TRACKED });
  expect(checked.problems).toEqual([]);
  return promptOf({ ...checked, map, persona, name: 'Vera', commands, shortcuts });
}

/** The parts that are not in the text, or not after the one before them: none, when every part is there in order. */
export function outOfOrder(text, parts) {
  let from = 0;
  const lost = [];
  for (const part of parts) {
    const at = text.indexOf(part, from);
    if (at < 0) lost.push(part);
    else from = at + part.length;
  }
  return lost;
}
