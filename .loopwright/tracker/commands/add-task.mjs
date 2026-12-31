import { defineCommand } from '../lib/command.mjs';
import { parseRef } from '../lib/refs.mjs';

// A blocker lives in the tracker of the RFC it blocks.
const wrongBlocker = (blockers, tracker) => blockers.map((text) => {
  try {
    return parseRef(text).tracker === tracker ? undefined : `--blocked-by ${text} is not in the same tracker as the RFC`;
  } catch (error) {
    return `--blocked-by: ${error.message}`;
  }
}).find(Boolean);

export const { summary, run, spec } = defineCommand({
  name: 'add-task', summary: 'Add a task to an RFC, with its blockers, and print its reference',
  positionals: ['rfc'],
  options: { title: { required: true }, 'body-file': { required: true }, 'blocked-by': { multiple: true }, label: { multiple: true } },
  check: (values, tracker) => wrongBlocker(values['blocked-by'], tracker),
  writes: true,
  act: (adapter, input) => adapter.addTask(input.ref, {
    ...input, blockedBy: [...new Set(input.blockedBy.map((text) => parseRef(text).ref))], labels: input.label,
  }),
});
