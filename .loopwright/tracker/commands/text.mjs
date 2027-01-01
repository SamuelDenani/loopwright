import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'text', summary: 'Print the text of an RFC or task',
  positionals: ['ref'], act: (adapter, { ref }) => adapter.text(ref),
});
