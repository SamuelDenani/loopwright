import { parseArgs } from 'node:util';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TrackerError } from '../lib/errors.mjs';
import { findAgentistics } from '../lib/agentistics.mjs';
import { readSettings, resolveSettings } from '../lib/settings.mjs';

export const summary = 'Say which tracker is in use, and which setting decided';

const WHY = { flag: '--tracker flag', project: 'project setting', user: 'user setting', default: 'base default' };
const HINT = `The Agentistics board is available on this machine. To track RFCs there, put this in ~/.loopwright/config.yml:

tracker:
  provider: agentask

To have the loop open its specialists as Agentistics sessions, add:

workers:
  provider: agentistics

This note is shown once.`;

function parseFlag(argv) {
  try {
    return parseArgs({ args: argv, options: { tracker: { type: 'string' } }, strict: true, allowPositionals: false }).values.tracker;
  } catch (error) {
    throw new TrackerError(`which: ${error.message}\nUsage: tracker which [--tracker github|agentask]`);
  }
}

// Remembered per machine. A mark that cannot be written only means the hint may show again, and says so.
function remember(path, now) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${now.toISOString()}\n`);
  } catch {
    return `\n(${path} could not be remembered, so this note may show again.)`;
  }
  return '';
}

export function run(argv, ctx) {
  const { provider, source } = resolveSettings({ ...readSettings(ctx), flag: parseFlag(argv) });
  const line = `tracker: ${provider} (${WHY[source]})`;
  const mark = join(ctx.home, '.loopwright', 'tracker', 'hint-shown');
  if (source !== 'default' || existsSync(mark) || !findAgentistics(ctx)) return { code: 0, out: line };
  return { code: 0, out: `${line}\n\n${HINT}${remember(mark, ctx.now())}` };
}
