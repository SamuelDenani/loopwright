import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'write', summary: 'Replace the text of an RFC, keeping the first text once',
  positionals: ['rfc'], options: { 'body-file': { required: true }, slug: {} },
  writes: true, act: (adapter, input) => adapter.write(input.ref, input),
});
