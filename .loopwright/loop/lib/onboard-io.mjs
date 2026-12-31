/** What every subcommand that takes `--input` needs: the argument, the text behind it, and the state it works on. */
import { readFileSync } from 'node:fs';

export const usage = (text) => ({ code: 2, out: text });

/** The `--input` value and what is left of `argv`, or `input: undefined` when it was not given. */
export function splitInput(argv) {
  const at = argv.indexOf('--input');
  if (at === -1 || at === argv.length - 1) return { rest: argv.filter((arg) => arg !== '--input'), input: undefined };
  return { rest: [...argv.slice(0, at), ...argv.slice(at + 2)], input: argv[at + 1] };
}

/** The value after `flag` and what is left of `argv`, or `value: undefined` when the flag is missing or has no value. */
export function takeFlag(argv, flag) {
  const at = argv.indexOf(flag);
  if (at === -1 || at === argv.length - 1) return { rest: argv.filter((arg) => arg !== flag), value: undefined };
  return { rest: [...argv.slice(0, at), ...argv.slice(at + 2)], value: argv[at + 1] };
}

/** The text of a file, or all of stdin for `-`, without the byte order mark that some editors put first. A file that cannot be read throws, with its path. */
export function readInput(input, ctx) {
  const text = input === '-' ? ctx.stdin() : readFileSync(input, 'utf8');
  return text.replace(/^\uFEFF/, '');
}

/** The JSON in `text`, or `{ error }`. */
export function parseJson(text) {
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return { error: `the input is not JSON: ${error.message}` };
  }
}
