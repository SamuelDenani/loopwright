// Decides whether a push to main publishes a release. It does only when that
// push is the one that made CHANGELOG.md describe the version in package.json,
// and only a release PR writes that. So a version with no changelog publishes
// nothing, and neither does a later edit to a section that is already there.
//
//   node .changeset/release.mjs <notes-file> <commit-before-the-push>
//
// Prints the tag and writes the notes, or prints nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkNote } from './note.mjs';

const FILE = 'CHANGELOG.md';

/** The text under `## <version>`, or undefined. */
const sectionOf = (changelog, version) =>
  (changelog ?? '').split(/^## /m).slice(1)
    .find((text) => text.split('\n', 1)[0].trim() === version)
    ?.replace(/^.*\n?/, '');

/** The notes of a section. Every line has to belong to one. */
function notesOf(section) {
  const notes = [];
  for (const line of section.split(/\r?\n/)) {
    if (line.trim() === '' || line.startsWith('### ')) continue;
    if (line.startsWith('- ')) notes.push(line.slice(2));
    else if (line.startsWith('  ') && notes.length > 0) notes.push(`${notes.pop()}\n${line.slice(2)}`);
    else throw new Error(`${FILE}: "${line}" is not part of a note`);
  }
  return notes;
}

export function plannedRelease({ version, changelog, before = null }) {
  const section = sectionOf(changelog, version);
  if (section === undefined || sectionOf(before, version) !== undefined) return null;
  const notes = notesOf(section);
  if (notes.length === 0) throw new Error(`${FILE} has no notes under ${version}`);
  notes.forEach(checkNote);
  return { tag: `v${version}`, notes: section.trim() };
}

/** CHANGELOG.md as a commit had it, null when it had none. An unknown commit throws. */
function changelogAt(commit) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  return git('ls-tree', '--name-only', commit, FILE) ? git('show', `${commit}:${FILE}`) : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const [notesFile, pushedOver] = process.argv.slice(2);
  const changelog = existsSync(FILE) ? readFileSync(FILE, 'utf8') : null;
  const release = plannedRelease({ version, changelog, before: changelogAt(pushedOver) });
  if (release) {
    writeFileSync(notesFile, `${release.notes}\n`);
    console.log(release.tag);
  }
}
