import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'create-rfc', summary: 'Create an RFC and print its reference',
  options: { title: { required: true }, 'body-file': { required: true } },
  writes: true, act: (adapter, input) => adapter.createRfc(input),
});
