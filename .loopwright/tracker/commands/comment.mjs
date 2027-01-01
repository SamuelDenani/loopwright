import { defineCommand } from '../lib/command.mjs';
import { number } from '../lib/refs.mjs';

// A GitHub comment id is a number; the board has ids of its own, which its adapter checks.
const badReplace = ({ replace }, tracker) => (tracker === 'github' && replace !== undefined && !number(replace)
  ? `--replace must be a comment id: digits, as printed by an earlier comment, not ${JSON.stringify(replace)}`
  : undefined);

export const { summary, run, spec } = defineCommand({
  name: 'comment', summary: 'Add a comment to an RFC or task, or with --replace edit one in place',
  positionals: ['ref'], options: { 'body-file': { required: true }, replace: {} },
  check: badReplace, writes: true, queued: true, act: (adapter, input) => adapter.comment(input.ref, input),
});
