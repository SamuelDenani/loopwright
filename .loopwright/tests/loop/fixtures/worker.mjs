// A new process for `loop worker`: `node worker.mjs <root> <home> [arguments]`, with the real environment, so that a test can kill it.
import { readFileSync } from 'node:fs';
import { runLoop } from '../../../loop/cli.mjs';
import { exec } from '../../../tracker/lib/context.mjs';

const [root, home, ...argv] = process.argv.slice(2);
const { code, out } = await runLoop(argv, { root, home, env: process.env, exec, now: new Date(), stdin: () => readFileSync(0, 'utf8') });
console.log(out);
process.exitCode = code;
