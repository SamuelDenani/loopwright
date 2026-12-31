import { TrackerError } from './errors.mjs';
import { githubAdapter } from '../adapters/github.mjs';

const noBoard = () => {
  throw new TrackerError('This version of Loopwright has no board adapter yet. Use a GitHub issue number, or pass --tracker github.');
};

const ADAPTERS = { github: githubAdapter, agentask: noBoard };

export const adapterFor = (tracker, ctx) => ADAPTERS[tracker](ctx);
