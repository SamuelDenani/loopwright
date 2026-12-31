import { defineCommand } from '../lib/command.mjs';

export const { summary, run } = defineCommand({
  name: 'block', summary: 'Mark a task as blocked, with the reason',
  positionals: ['ref'], options: { reason: { required: true } },
  act: (adapter, input) => adapter.block(input.ref, input),
});
