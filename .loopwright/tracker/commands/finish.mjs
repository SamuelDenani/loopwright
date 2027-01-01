import { defineCommand } from '../lib/command.mjs';
import { number } from '../lib/refs.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'finish', summary: 'Close a task whose PR is merged',
  positionals: ['ref'], options: { pr: { required: true }, session: {} },
  check: ({ pr }) => (number(pr) ? undefined : `--pr must be a PR number, not ${JSON.stringify(pr)}`),
  prepare: (input) => ({ ...input, pr: Number(number(input.pr)) }),
  writes: true, queued: true, act: (adapter, input) => adapter.finish(input.ref, input),
});
