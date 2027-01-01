import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'check', summary: 'Check that the tracker answers',
  act: (adapter) => adapter.check(),
});
