import { parseArgs } from 'node:util';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TrackerError } from '../lib/errors.mjs';
import { findAgentistics } from '../lib/agentistics.mjs';
import { repoName, bareGhRepo, ghDefault } from '../lib/repo.mjs';
import { readSettings, resolveSettings, sourceLabel } from '../lib/settings.mjs';

export const summary = 'Say which tracker is in use, and which setting decided';
export const spec = { positionals: [], options: { tracker: {} } };

const HINT = `The Agentistics board is available on this machine. To track RFCs there, put this in ~/.loopwright/config.yml:

tracker:
  integration: agentistics

That mirrors the issues in the board too. To keep the board alone, add issues: false under tracker.

Sessions that Agentistics opens use workers by themselves. To stop that, add:

workers:
  provider: subagent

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

// Line 2 and the lines that fix a bare `gh` that would not mean origin. No origin is exit 3: GitHub cannot be asked.
function repositoryLines(ctx) {
  let origin;
  try {
    origin = repoName(ctx);
  } catch (error) {
    throw new TrackerError(error.message, 3);
  }
  const fixes = [];
  if (ctx.env.GH_REPO && ctx.env.GH_REPO !== origin) fixes.push('unset GH_REPO');
  if (!ctx.env.GH_REPO || ctx.env.GH_REPO !== origin) {
    if (ghDefault(ctx) !== origin) fixes.push(`gh repo set-default ${origin}`);
  }
  return { lines: [`repository: ${origin}`, ...fixes], refused: fixes.length > 0 };
}

export function run(argv, ctx) {
  const { provider, source, mirrored } = resolveSettings({ ...readSettings(ctx), flag: parseFlag(argv) });
  const { lines, refused } = repositoryLines(ctx);
  const name = mirrored ? 'agentistics board, mirrored in issues' : provider;
  const line = [`tracker: ${name} (${sourceLabel(source, 'tracker')})`, ...lines].join('\n');
  if (refused) return { code: 1, out: line };
  const mark = join(ctx.home, '.loopwright', 'tracker', 'hint-shown');
  if (source !== 'default' || existsSync(mark) || !findAgentistics(ctx)) return { code: 0, out: line };
  return { code: 0, out: `${line}\n\n${HINT}${remember(mark, ctx.now())}` };
}
