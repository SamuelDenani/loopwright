import { parseArgs } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TrackerError } from './errors.mjs';
import { parseRef } from './refs.mjs';
import { adapterFor } from './adapter.mjs';
import { readSettings, resolveSettings } from './settings.mjs';
import { runOnBoard } from './board-run.mjs';
import { findByIssue } from './rfc-folder.mjs';
import { mirrorRefusal } from './marker.mjs';
import { repoName } from './repo.mjs';

const camel = (name) => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());

function usageLine(name, positionals, options) {
  const flags = Object.entries(options).map(([key, option]) => (option.required ? `--${key} <${key}>` : `[--${key} <${key}>]`));
  return ['Usage: tracker', name, ...positionals.map((positional) => `<${positional}>`), ...flags].join(' ');
}

// A number that the RFC folder records is a mirror of a board ref, so it is refused before anything can reach GitHub.
function refuseMirror(ctx, number) {
  if (!existsSync(join(ctx.root, 'docs', 'rfcs'))) return;
  const repo = repoName(ctx);
  const hit = findByIssue(ctx.root, number, repo);
  if (!hit) return;
  if (hit.issues === null || hit.issues === repo) throw mirrorRefusal(number, hit.ref);
  throw new TrackerError(`#${number} is recorded for ${hit.ref} in ${hit.issues}, but this checkout's origin is ${repo}, so the number means something else here. Use ${hit.ref}.`, 1);
}

function readBody(path, problem) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw problem(`cannot read ${path} (${error.code ?? error.message}). Check the path.`);
  }
  if (!text.trim()) throw problem(`${path} is empty. Write the text there first.`);
  return text;
}

// Parses and validates; every failure is exit 2 with the usage line. `options` is { name: { required, multiple } }, all text.
function parse(argv, { positionals, options }, problem) {
  let parsed;
  try {
    const defs = Object.fromEntries(Object.entries(options).map(([key, { multiple }]) => [key, { type: 'string', multiple: Boolean(multiple) }]));
    parsed = parseArgs({ args: argv, options: defs, strict: true, allowPositionals: true });
  } catch (error) {
    throw problem(error.message);
  }
  if (parsed.positionals.length !== positionals.length) throw problem(`expected ${positionals.length} argument(s), got ${parsed.positionals.length}`);
  const values = { ...parsed.values };
  for (const [key, { required, multiple }] of Object.entries(options)) {
    if (multiple) values[key] ??= [];
    else if (required && !values[key]?.trim()) throw problem(`--${key} is required`);
  }
  return { values, args: parsed.positionals };
}

// A command only parses, picks the adapter and prints. `check(values, tracker)` returns a problem text, or nothing.
// `writes`: it changes the board, so the queue is replayed first. `queued`: it waits in the queue when the board is down.
export function defineCommand({ name, summary, positionals = [], options = {}, check = () => undefined, prepare = (input) => input, writes = false, queued = false, act }) {
  const byRef = positionals.length > 0;
  const spec = { positionals, options: byRef ? options : { ...options, tracker: {} } };
  const usage = usageLine(name, positionals, spec.options);
  const problem = (text) => new TrackerError(`${name}: ${text}\n${usage}`);

  async function run(argv, ctx) {
    const { values, args } = parse(argv, spec, problem);
    let target;
    try {
      target = byRef ? parseRef(args[0]) : { tracker: resolveSettings({ ...readSettings(ctx), flag: values.tracker }).provider };
    } catch (error) {
      throw error.code === 2 && byRef ? problem(error.message) : error;
    }
    if (byRef && target.tracker === 'github') refuseMirror(ctx, target.ref);
    const found = check(values, target.tracker);
    if (found) throw problem(found);
    if ('body-file' in options) values.body = readBody(values['body-file'], problem);
    const input = prepare(Object.fromEntries(Object.entries({ ...values, ref: target.ref }).map(([key, value]) => [camel(key), value])));
    const adapter = adapterFor(target.tracker, ctx);
    const result = await (writes && target.tracker === 'agentask' ? runOnBoard({ adapter, name, queued, input, act }) : act(adapter, input));
    return { code: 0, out: typeof result === 'string' ? result : JSON.stringify(result, null, 2) };
  }
  return { summary, run, spec };
}
