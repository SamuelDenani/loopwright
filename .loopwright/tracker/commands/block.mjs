import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'block', summary: 'Mark a task as blocked, with the reason',
  positionals: ['ref'], options: { reason: { required: true } }, writes: true, queued: true,
  act: (adapter, input) => adapter.block(input.ref, input),
});
