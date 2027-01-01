import { safe } from '../../../tracker/lib/safe.mjs';

const WAY_ON = 'Do not work around it: end with `node .loopwright/loop/cli.mjs worker return <dispatch> --input -`, and say in the answer what you needed, so that the leader does it.';

/** What was refused (as a worker's own words, shown as data), what a worker may do instead, and the way on. */
export const refusal = (what, allowed) => `${what} ${allowed ? `A worker may use: ${allowed}. ` : ''}${WAY_ON}`;

export const shown = (words) => `\`${safe(words.join(' '), 60)}\``;
