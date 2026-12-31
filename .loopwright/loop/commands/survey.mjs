/** `loop survey`: the areas of this repo, proposed, for a person to confirm. */
import { survey } from '../lib/survey.mjs';

export const summary = 'Propose the areas of this repo, from what git tracks. Writes nothing. --json for the rest of the loop.';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const listOf = (title, items) => (items.length > 0 ? ['', `${title}:`, ...items.map((item) => `  ${item}`)] : []);

const MAX_FOLDERS = 12;

/** Where the unplaced files are, by folder, the biggest first, so that a hundred folders still fit on a screen. --json has every file. */
function byFolder(paths) {
  const counts = new Map();
  for (const path of paths) {
    const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.';
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  const folders = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const shown = folders.slice(0, MAX_FOLDERS).map(([folder, count]) => `${folder} (${plural(count, 'file')})`);
  const hidden = folders.length - MAX_FOLDERS;
  return hidden > 0 ? [...shown, `and ${plural(hidden, 'more folder')}, with --json`] : shown;
}

function areaLines({ id, paths, stack, sourceFiles }) {
  const what = [...(stack.length > 0 ? [stack.join(', ')] : []), plural(sourceFiles, 'source file')].join(', ');
  return [`- ${id} (${what})`, ...paths.map((path) => `    ${path}`)];
}

export function format(result) {
  const languages = result.languages.map(({ name, files }) => `${name} (${plural(files, 'file')})`).join(', ') || 'none';
  const commands = result.commands ? Object.entries(result.commands).map(([name, command]) => `${name}: ${command}`) : [];
  return [
    'Proposed areas of this repo, for you to confirm. Nothing was written.',
    '',
    `Languages, tests included: ${languages}`,
    ...listOf('Commands the gate runs', commands),
    '',
    `Areas (${result.areas.length}):`,
    ...result.areas.flatMap(areaLines),
    ...listOf(`Unplaced: ${plural(result.unplaced.length, 'source file')} that no area covers, by folder`, byFolder(result.unplaced)),
    ...(result.unplacedTests.length > 0 ? ['', `Tests that no area mirrors: ${plural(result.unplacedTests.length, 'file')}. They go to the same place as the unplaced files.`] : []),
    ...listOf('Shared files, which almost every task touches', result.shared),
    ...listOf('CLAUDE.md files, which the areas can start from', result.claudeMd),
    ...listOf('Agents of its own', result.agents),
    ...listOf('Notes', result.notes),
  ].join('\n');
}

export function run(argv, { root }) {
  const unknown = argv.filter((arg) => arg !== '--json');
  if (unknown.length > 0) return { code: 2, out: `loop survey: unknown argument ${unknown.join(' ')}. The only one is --json.` };
  const result = survey(root);
  return { code: 0, out: argv.includes('--json') ? JSON.stringify(result, null, 2) : format(result) };
}
