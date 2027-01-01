/** Shared by the tests that hold the skills and docs/loopwright/workers.md to the code of `loop worker`. */
import { run } from '../loop/commands/worker.mjs';

/** `{ sub: { positionals, flags: Map(name -> { required, value }) } }` from the usage lines that `loop worker` prints. */
export async function usageOf() {
  const { out } = await run([], {});
  const shapes = {};
  for (const [, sub, rest] of out.matchAll(/^Usage: loop worker (\w+)(.*)$/gm)) {
    const flags = new Map([...rest.matchAll(/(\[)?--([a-z]+)(?: (<[^>]+>|[a-z]+(?:\|[a-z]+)*))?/g)].map(([, open, name, value]) => [name, { required: !open, value: Boolean(value) }]));
    shapes[sub] = { positionals: [...rest.split(/ \[?--/)[0].matchAll(/<[^>]+>/g)].length, flags };
  }
  return shapes;
}

/** What is wrong with a call `worker <words>`, against the usage of its subcommand. Empty when it is right. */
export function problemsOfCall(words, usage) {
  const [sub, ...rest] = words;
  const shape = usage[sub];
  if (!shape) return [`no subcommand "${sub}"`];
  const seen = new Set();
  let positionals = 0;
  const problems = [];
  for (let at = 0; at < rest.length; at += 1) {
    const flag = rest[at].startsWith('--') ? shape.flags.get(rest[at].slice(2)) : null;
    if (!rest[at].startsWith('--')) positionals += 1;
    else if (!flag) problems.push(`${rest[at]} is not a flag of worker ${sub}`);
    else seen.add(rest[at].slice(2));
    if (flag?.value) at += 1;
  }
  if (positionals !== shape.positionals) problems.push(`takes ${shape.positionals} positional, has ${positionals}`);
  [...shape.flags].filter(([name, { required }]) => required && !seen.has(name)).forEach(([name]) => problems.push(`lacks --${name}`));
  return problems;
}

/** Every state that `workerState` can give: what each combination of its inputs comes to. */
export async function statesOf() {
  const { workerState } = await import('../loop/lib/worker/state.mjs');
  const running = (activity) => ({ status: 'running', activity });
  const rows = [undefined, running('working'), running('waiting'), running('waiting-approval'), running('exited'), { status: 'exited' }, { status: 'lost' }, { status: 'other' }];
  const found = new Set();
  for (const answered of [true, false]) for (const listRead of [true, false]) for (const row of rows) for (const now of ['2026-01-01T00:00:10Z', '2026-01-01T00:10:00Z']) {
    found.add(workerState({ answered, row, listRead, openedAt: '2026-01-01T00:00:00Z', now }));
  }
  return [...found].sort();
}
