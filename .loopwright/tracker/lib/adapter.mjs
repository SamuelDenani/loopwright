import { githubAdapter } from '../adapters/github.mjs';
import { agentaskAdapter } from '../adapters/agentask.mjs';

const ADAPTERS = { github: githubAdapter, agentask: agentaskAdapter };

export const adapterFor = (tracker, ctx) => ADAPTERS[tracker](ctx);
