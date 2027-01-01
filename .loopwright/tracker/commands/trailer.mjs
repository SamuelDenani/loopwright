import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'trailer', summary: 'Print the line a PR body carries to link its task',
  positionals: ['ref'], options: { base: { required: true }, repo: {} },
  check: (values) => (values.repo !== undefined && !/^[\w.-]+\/[\w.-]+$/.test(values.repo) ? '--repo takes owner/repo' : undefined),
  act: (adapter, input) => adapter.trailer(input.ref, input),
});
