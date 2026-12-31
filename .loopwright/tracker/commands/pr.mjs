import { defineCommand } from '../lib/command.mjs';

const problem = ({ url, state }) => {
  if (!/^https?:\/\/\S+$/.test(url)) return `--url must be an http or https address, not ${JSON.stringify(url)}`;
  return ['open', 'ready'].includes(state) ? undefined : `--state must be open or ready, not ${JSON.stringify(state)}`;
};

export const { summary, run, spec } = defineCommand({
  name: 'pr', summary: 'Tell the tracker which PR carries a task, and whether it is ready',
  positionals: ['ref'], options: { url: { required: true }, state: { required: true } },
  check: problem, writes: true, queued: true, act: (adapter, input) => adapter.pr(input.ref, input),
});
