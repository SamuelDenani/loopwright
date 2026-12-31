// A new process for each call: `node call.mjs <root> <command> [arguments]`, with the input on stdin.
import { readFileSync } from 'node:fs';
import { runLoop } from '../../../loop/cli.mjs';

const [root, ...argv] = process.argv.slice(2);
const { code, out } = await runLoop(argv, { root, home: root, now: new Date('2026-01-02T03:04:05Z'), stdin: () => readFileSync(0, 'utf8') });
console.log(out);
process.exitCode = code;
