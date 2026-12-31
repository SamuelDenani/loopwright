import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'start', summary: 'Take the task to work on it',
  positionals: ['ref'], writes: true, act: (adapter, { ref }) => adapter.start(ref),
});
