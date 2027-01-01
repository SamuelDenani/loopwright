import { defineCommand } from '../lib/command.mjs';
import { UPSTREAM } from '../adapters/upstream.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'link', summary: 'Record an issue of another repository on an RFC or task, to close from its PR',
  positionals: ['ref'], options: { issue: { required: true } },
  check: ({ issue }) => (UPSTREAM.test(issue) ? undefined : `--issue must be owner/repo#N, not ${JSON.stringify(issue)}`),
  act: (adapter, input) => adapter.link(input.ref, input),
});
