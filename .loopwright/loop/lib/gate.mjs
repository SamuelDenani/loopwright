/** What the gate's config says about this repo. Read only: the loop never writes to it. */
import { join } from 'node:path';
import { readJson } from './files.mjs';

const DEFAULTS = { sources: {}, collectors: {} };
const UNCONFIGURED = 'unconfigured';

/** The config, or the defaults alone in a repo that has none. */
export const readConfig = (root) => ({ ...DEFAULTS, ...readJson(join(root, '.loopwright/config.json')) });

/** `[name, entry]` for each collector that has a tool behind it. */
export const configuredCollectors = ({ collectors }) =>
  Object.entries(collectors).filter(([, { adapter }]) => adapter !== UNCONFIGURED);

/** With no collector that measures, there is no gate and the repo has no verdict. */
export const gateIsPresent = (config) => configuredCollectors(config).length > 0;
