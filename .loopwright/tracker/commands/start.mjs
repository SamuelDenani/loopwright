import { defineCommand } from '../lib/command.mjs';

export const { summary, run } = defineCommand({
  name: 'start', summary: 'Take the task to work on it',
  positionals: ['ref'], act: (adapter, { ref }) => adapter.start(ref),
});
