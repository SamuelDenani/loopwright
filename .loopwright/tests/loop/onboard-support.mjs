/** Shared by the onboarding tests: a small shop with no gate, and calls that go through stdin the way the skill's do. */
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { readYaml } from '../../loop/lib/files.mjs';
import { callLoop, makeRepo } from './support.mjs';

const CALL = resolve(import.meta.dirname, 'fixtures/call.mjs');

export const SHOP = {
  'src/checkout/place.ts': 'export type Cents = number;\n\nexport function place(total: Cents): Cents {\n  return total;\n}\n',
  'src/checkout/totals.ts': 'import { Cents } from "./place";\nexport const zero: Cents = 0;\n',
  'src/catalog/list.ts': 'export const list = [];\n',
  'src/catalog/price.ts': 'export const price = 1;\n',
  'tests/checkout/place.test.ts': 'test("x", () => {});\n',
  'README.md': '# shop\n',
  'package-lock.json': '{}\n',
  '.github/workflows/ci.yml': 'name: ci\n',
};

export const AREAS = { areas: [{ id: 'checkout', paths: ['src/checkout/**', 'tests/checkout/**'] }, { id: 'catalog', paths: ['src/catalog/**'] }], rest: true };

/** What a person says for the other questions of a repo with no gate. */
export const OTHER_ANSWERS = {
  product: 'An online shop.',
  never: ['A paid order is never charged twice.'],
  offLimits: [{ path: 'src/generated/**', why: 'generated from the schema' }],
  replacing: [{ path: 'src/catalog/list.ts', why: 'moves to the new catalog service' }],
  commands: { test: 'go test ./...' },
  shortcuts: { skippedTests: ['t.Skip('] },
  names: { coordinator: 'Nora', areas: { checkout: { builder: 'Vera', reviewer: 'Otto' } } },
};

export const shop = (extra = {}) => makeRepo({ ...SHOP, ...extra });
export const onboard = (root, args, input) => callLoop(['onboard', ...args], { root, stdin: input === undefined ? '' : JSON.stringify(input) });
export const answer = (root, key, value) => onboard(root, ['answer', key, '--input', '-'], value);
export const report = (root, value) => onboard(root, ['map', '--input', '-'], value);
export const status = async (root) => JSON.parse((await onboard(root, ['status', '--json'])).out);

export const mapOf = (root) => readYaml(join(root, '.loopwright/map.yml'));
export const stateOf = (root) => readYaml(join(root, '.loopwright/onboarding.yml'));
export const lines = (out) => out.split('\n');

export const reportOf = (area, extra = {}) => ({ area, does: `${area} does its part.`, ...extra });

/** Start, and answer every question that a repo with no gate is asked. */
export async function answerAll(root, areas = AREAS) {
  await onboard(root, ['start']);
  await answer(root, 'areas', areas);
  for (const [key, value] of Object.entries(OTHER_ANSWERS)) await answer(root, key, value);
}

/** Each call is a process of its own, which shares nothing with the next but the files. */
export function inNewProcess(root, args, input = '') {
  return new Promise((done) => {
    const child = spawn(process.execPath, [CALL, root, 'onboard', ...args], { stdio: ['pipe', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.on('exit', (code) => done({ code, out: out.trimEnd() }));
    child.stdin.end(input === '' ? '' : JSON.stringify(input));
  });
}
