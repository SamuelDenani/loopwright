import { defineCommand } from '../lib/command.mjs';

// Not a command that `writes`: it asks GitHub first, so a GitHub that is down changes nothing, and replays the queue itself.
export const { summary, run, spec } = defineCommand({
  name: 'reconcile', summary: 'Compare an RFC with its PRs: finish what merged, print what disagrees',
  positionals: ['rfc'], act: (adapter, { ref }) => adapter.reconcile(ref),
});
