/** `loop onboard check [--input <file|->] [--timeout <seconds>]`: runs the test command of each area, once. */
import { writeAreas, claudeProblem } from '../claude-areas.mjs';
import { setRed, testKeys } from '../check-state.mjs';
import { gateIsPresent, readConfig } from '../gate.mjs';
import { openMap, writeMap } from '../map-doc.mjs';
import { describeNext, lockPath, nextStep, progressOf, readState, today, writeState } from '../onboarding.mjs';
import { parseJson, readInput, splitInput, usage } from '../onboard-io.mjs';
import { personaStatus } from '../persona-files.mjs';
import { refused } from '../refusal.mjs';
import { isObject, isSentence, unknownFields } from '../shape.mjs';
import { runShell } from '../shell-run.mjs';
import { withLock } from '../lock.mjs';

export const summary = 'Run the test command of each area once. A red one is refused, unless --input says why it is red today.';

const DEFAULT_SECONDS = 600;
const problem = (what) => refused([{ rule: 'check', what }]);

/** `{ red }`, or the problems with the reasons given for red areas. */
function redOf(input, areas) {
  if (input === undefined) return { red: {} };
  if (!isObject(input)) return { errors: ['the input must be { "red": { "<area>": "why it is red today" } }'] };
  const errors = unknownFields(input, ['red'], 'the input');
  const red = input.red ?? {};
  if (!isObject(red)) return { errors: [...errors, 'red must be { "<area>": "why it is red today" }'] };
  for (const [id, why] of Object.entries(red)) {
    const area = areas.find((one) => one.id === id);
    if (!area) errors.push(`red: unknown area "${id}"; the areas are ${areas.map((one) => one.id).join(', ')}`);
    else if (!area.test) errors.push(`red: ${id} has no test command, so it cannot be red`);
    else if (!isSentence(why)) errors.push(`red.${id} must say why`);
  }
  return errors.length > 0 ? { errors } : { red };
}

const howItEnded = ({ code, signal, timedOut }, seconds) => {
  if (timedOut) return `was stopped after ${seconds} s, the time limit`;
  return signal ? `was killed by ${signal}` : `exited with code ${code}`;
};

/** Each distinct command runs once. A failing `needs` is told from a failing `run`, and the `run` after it is not tried. */
async function runAreas(areas, { root, timeoutMs, log }) {
  const results = new Map();
  const outcomes = [];
  for (const { id, test } of areas) {
    if (!test) {
      outcomes.push({ id, none: true });
      continue;
    }
    const steps = [['needs', test.needs], ['run', test.run]].filter(([, command]) => command);
    let failed = null;
    for (const [label, command] of steps) {
      if (!results.has(command)) {
        log(`$ ${command}`);
        results.set(command, { ...(await runShell(command, { cwd: root, timeoutMs })), first: id });
      }
      const result = results.get(command);
      if (result.code !== 0 || result.timedOut) {
        failed = { label, command, result };
        break;
      }
    }
    outcomes.push({ id, failed, command: test.run });
  }
  return outcomes;
}

function describeFailure({ id, failed: { label, command, result } }, seconds) {
  const head = `${id}: ${label} \`${command}\` ${howItEnded(result, seconds)}${label === 'needs' ? '; its test was not run' : ''}`;
  if (result.first !== id) return `${head}. It is the command of ${result.first}, which failed above.`;
  return `${head}. The end of its output:\n${result.tail.split('\n').map((line) => `  ${line}`).join('\n')}`;
}

/** `{ seconds, input }` from the arguments, or the refusal. */
function argumentsOf(argv) {
  const { rest, input } = splitInput(argv);
  const at = rest.indexOf('--timeout');
  const seconds = at === -1 ? DEFAULT_SECONDS : Number(rest[at + 1]);
  const fine = seconds > 0 && rest.length === (at === -1 ? 0 : 2);
  return fine ? { seconds, input } : { refusal: usage('loop onboard check: it takes --input <file|-> and --timeout <seconds>, both optional.') };
}

/** Everything that is needed before a command runs, or the refusal. Nothing is written. */
function prepare(ctx, argv) {
  const args = argumentsOf(argv);
  if (args.refusal) return args;
  const state = readState(ctx.root);
  if (state === null) return { refusal: problem('onboarding was not started: run loop onboard start first') };
  const map = openMap(ctx.root).toJS();
  const gate = gateIsPresent(readConfig(ctx.root));
  const progress = progressOf(state, map, gate);
  if (progress.areas.all.length === 0 || progress.areas.missing.length > 0) return { refusal: problem(`not mapped yet: ${progress.areas.missing.join(', ') || 'the areas are not confirmed'}; map every area first`) };
  const given = args.input === undefined ? { value: undefined } : parseJson(readInput(args.input, ctx));
  const { red, errors } = given.error ? { errors: [given.error] } : redOf(given.value, map.areas);
  const wrong = errors ?? [claudeProblem(ctx.root)].filter(Boolean);
  if (wrong.length > 0) return { refusal: refused(wrong.map((what) => ({ rule: 'check', what }))) };
  return { seconds: args.seconds, state, map, gate, progress, red };
}

/** What each outcome comes to: a line to print, a reason to write in the map (or null to take it away), or a refusal. */
function judge(outcomes, { map, red, seconds }) {
  const lines = [];
  const refusals = [];
  const reasons = {};
  for (const outcome of outcomes) {
    const why = red[outcome.id] ?? map.areas.find(({ id }) => id === outcome.id).test?.red;
    if (outcome.none) lines.push(`${outcome.id}: no test command`);
    else if (!outcome.failed) { reasons[outcome.id] = null; lines.push(`${outcome.id}: passed (${outcome.command})`); }
    else if (why) { reasons[outcome.id] = why; lines.push(`${outcome.id}: red, accepted: ${why}`); }
    else refusals.push({ rule: 'check', what: describeFailure(outcome, seconds) });
  }
  return { lines, refusals, reasons };
}

/** The commands ran without the lock, which could be long. The map is read again now: only the reasons for red are written into it. */
function commit({ root, now }, { checked, reasons, progress, gate }) {
  const doc = openMap(root);
  for (const [id, why] of Object.entries(reasons)) if ((doc.toJS().areas ?? []).some((area) => area.id === id && area.test)) setRed(doc, id, why);
  writeMap(root, doc);
  const state = readState(root);
  const after = { ...state, checked, phases: { ...state.phases, check: today(now) } };
  writeState(root, after);
  if (personaStatus(root, progress.areas.all).missing.length === 0) writeAreas(root, doc.toJS());
  return describeNext(nextStep(after, progress, gate));
}

export async function run(argv, ctx) {
  const prepared = prepare(ctx, argv);
  if (prepared.refusal) return prepared.refusal;
  const printed = [];
  const log = ctx.log ?? ((line) => printed.push(line));
  const outcomes = await runAreas(prepared.map.areas, { root: ctx.root, timeoutMs: prepared.seconds * 1000, log });
  const { lines, refusals, reasons } = judge(outcomes, prepared);
  if (refusals.length > 0) return { code: 1, out: [...printed, refused(refusals).out].join('\n') };
  // The keys are those of the tests that ran: a test changed meanwhile is not checked, and status says so.
  const next = await withLock(lockPath(ctx.root), () => commit(ctx, { ...prepared, checked: testKeys(prepared.map), reasons }));
  return { code: 0, out: [...printed, ...lines, next].join('\n') };
}
