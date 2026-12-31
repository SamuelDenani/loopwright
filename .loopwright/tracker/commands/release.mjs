import { defineCommand } from '../lib/command.mjs';

export const { summary, run } = defineCommand({
  name: 'release', summary: 'Release the lease on an RFC',
  positionals: ['rfc'], writes: true, act: (adapter, { ref }) => adapter.release(ref),
});
