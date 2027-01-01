import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'show', summary: 'Print an RFC or task as JSON: state, parent, blockers and tasks',
  positionals: ['ref'], act: (adapter, { ref }) => adapter.show(ref),
});
