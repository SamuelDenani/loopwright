import { defineCommand } from '../lib/command.mjs';

export const { summary, run } = defineCommand({
  name: 'comment', summary: 'Add a comment to an RFC or task',
  positionals: ['ref'], options: { 'body-file': { required: true } },
  act: (adapter, input) => adapter.comment(input.ref, input),
});
