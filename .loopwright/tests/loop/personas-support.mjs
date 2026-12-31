/** Shared by the tests of the personas and of the check: an onboarded shop up to the map, and personas that are valid. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFiles } from './support.mjs';
import { AREAS, answerAll, mapOf, onboard, report, reportOf, shop } from './onboard-support.mjs';

export const personaPath = (area, role, ext = 'md') => `.loopwright/personas/${area}/${role}.${ext}`;
export const read = (root, rel) => readFileSync(join(root, rel), 'utf8');
export const send = (root, input) => onboard(root, ['personas', '--input', '-'], input);

export const nameOf = (root, area, role) => mapOf(root).areas.find(({ id }) => id === area).names[role];

/** A persona that breaks no rule, for `area` and `role`; `extra` is added to the end of the part before the direct session. */
export function bodyOf(root, area, role, extra = '') {
  const direct = role === 'builder' ? ['<!-- direct session -->', 'Pair with the person.'] : [];
  const run = mapOf(root).areas.find(({ id }) => id === area).test?.run;
  const proof = role === 'builder' && run ? ` You prove a change with: ${run}` : '';
  return [`You are ${nameOf(root, area, role)}, the ${role} of ${area}.${proof}`, 'It starts in src/checkout/place.ts:1.', extra, ...direct].filter(Boolean).join('\n');
}

export const personaOf = (root, area, role, extra) => ({ area, role, body: bodyOf(root, area, role, extra) });

let template;

/** A shop with every question answered and every area mapped. Built once per file and copied, since it takes a second. */
export async function mappedShop(extra = {}) {
  template ??= (async () => {
    const root = shop();
    await answerAll(root);
    for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area, { test: { run: 'true' } }));
    return root;
  })();
  const root = mkdtempSync(join(tmpdir(), 'lw-copy-'));
  cpSync(await template, root, { recursive: true });
  writeFiles(root, extra);
  return root;
}

export async function sendAll(root, areas = ['checkout', 'catalog', 'rest']) {
  for (const area of areas) for (const role of ['builder', 'reviewer']) await send(root, personaOf(root, area, role));
}

/** A person edits the builder of checkout by hand. */
export function edit(root) {
  mkdirSync(join(root, '.loopwright/personas/checkout'), { recursive: true });
  writeFileSync(join(root, personaPath('checkout', 'builder')), `${bodyOf(root, 'checkout', 'builder', 'Edited by hand.')}\n`);
}

export const check = (root, input, ...args) => onboard(root, ['check', ...(input === undefined ? [] : ['--input', '-']), ...args], input);

/** A shop whose areas have these test commands (`null` for none). */
export async function withTests(tests, files = {}) {
  const root = shop(files);
  await answerAll(root, AREAS);
  for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area, { test: tests[area] ?? null }));
  return root;
}

export const PASSING = { checkout: { run: 'echo fine' }, catalog: { run: 'true' } };
export const failing = (extra = {}) => ({ ...PASSING, catalog: { run: 'for i in $(seq 1 30); do echo "out $i"; done; exit 3', ...extra } });
