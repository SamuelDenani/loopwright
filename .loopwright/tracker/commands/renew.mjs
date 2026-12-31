import { defineCommand } from '../lib/command.mjs';

export const { summary, run } = defineCommand({
  name: 'renew', summary: 'Renew the lease on an RFC',
  positionals: ['rfc'], act: (adapter, { ref }) => adapter.renew(ref),
});
