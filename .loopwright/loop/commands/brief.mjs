/** `loop brief --input <file|-> [--out <file>]`: the prompt of a dispatch, or the reasons that the brief cannot be one. */
import { lstatSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { checkBrief, personaRole, promptOf } from '../lib/brief.mjs';
import { scanFences, unclosedMessage } from '../lib/fences.mjs';
import { writeText } from '../lib/files.mjs';
import { gateIsPresent, readConfig } from '../lib/gate.mjs';
import { readMap } from '../lib/map.mjs';
import { describeNext, readState } from '../lib/onboarding.mjs';
import { parseJson, readInput, splitInput, takeFlag, usage } from '../lib/onboard-io.mjs';
import { personaFile } from '../lib/persona-files.mjs';
import { personaText } from '../lib/personas.mjs';
import { refused } from '../lib/refusal.mjs';
import { standing } from '../lib/standing.mjs';
import { knownFiles } from '../lib/tracked.mjs';
import { run as commands } from './commands.mjs';
import { run as shortcuts } from './shortcuts.mjs';

export const summary = 'Build the prompt of a dispatch from a brief (JSON). Refuses a brief with a gap. --out writes it to a file that is not there yet.';

const problem = (what) => refused([{ rule: 'brief', what }]);
const ONBOARD = 'run /onboard first';
const USAGE = 'loop brief: it takes --input <file|-> with the brief as JSON, and --out <file> to write the prompt to a file that is not there yet.';

/** The real path of the nearest folder that exists, with the rest of the path after it: the file need not be there. */
function realPath(path) {
  try {
    return realpathSync.native(path);
  } catch {
    const up = dirname(path);
    return up === path ? path : join(realPath(up), basename(path));
  }
}

const exists = (path) => {
  try {
    return lstatSync(path) !== null;
  } catch {
    return false;
  }
};

const isFolder = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** The file that `--out` names, or the reason that nothing may be written there. */
function placeOf(root, out) {
  const target = resolve(root, out);
  const inside = relative(realPath(root), realPath(target)).toLowerCase();
  if (inside.startsWith('.loopwright/')) return { error: `${out} is inside .loopwright/, which is not the place for a prompt` };
  if (exists(target)) return { error: `${out} is already there, and a prompt is not written over a file` };
  return { target };
}

function assemble(root, ctx, map, input) {
  const checked = checkBrief(input, { map, tracked: knownFiles(root) });
  if (checked.problems.length > 0) return refused(checked.problems);
  const role = personaRole(checked.brief.role);
  const persona = personaText(root, checked.area, role);
  if (persona.error) return problem(persona.error);
  const { unclosed } = scanFences(persona.text);
  if (unclosed !== null) return problem(`${personaFile(checked.area, role)} has ${unclosedMessage(unclosed)}`);
  return { code: 0, out: promptOf({ ...checked, map, persona: persona.text, name: persona.name, commands: commands([], ctx).out, shortcuts: shortcuts([], ctx).out }) };
}

/** `{ input, out }`, with `out` null when the prompt goes to stdout, or `{ bad }` when the arguments are not those of the command. */
function argumentsOf(argv, root) {
  const { rest, input } = splitInput(argv);
  const { rest: extra, value } = takeFlag(rest, '--out');
  const wantsOut = rest.includes('--out');
  const noFile = wantsOut && (value === undefined || value.trim() === '' || isFolder(resolve(root, value)));
  return extra.length > 0 || input === undefined || noFile ? { bad: true } : { input, out: wantsOut ? value : null };
}

export function run(argv, ctx) {
  const { root } = ctx;
  const { input, out, bad } = argumentsOf(argv, root);
  if (bad) return usage(USAGE);
  const map = readMap(root);
  if (map === null) return problem(`there is no .loopwright/map.yml: ${ONBOARD}`);
  const { complete, next } = standing(root, readState(root), map, gateIsPresent(readConfig(root)));
  if (!complete) return problem(`onboarding is not complete, so no persona is known: ${ONBOARD}. ${describeNext(next)}`);
  const where = out === null ? {} : placeOf(root, out);
  if (where.error) return problem(where.error);
  const { value, error } = parseJson(readInput(input, ctx));
  if (error) return problem(error.replace('the input', 'the brief'));
  const result = assemble(root, ctx, map, value);
  if (result.code !== 0 || out === null) return result;
  writeText(where.target, result.out);
  return { code: 0, out: where.target };
}
