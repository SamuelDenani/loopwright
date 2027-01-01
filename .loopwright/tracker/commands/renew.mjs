import { defineCommand } from '../lib/command.mjs';

export const { summary, run, spec } = defineCommand({
  name: 'renew', summary: 'Renew the lease on an RFC',
  positionals: ['rfc'], writes: true, act: (adapter, { ref }) => adapter.renew(ref),
});
