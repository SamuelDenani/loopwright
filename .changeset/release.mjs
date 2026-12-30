// Decides whether main holds a release to publish. It does only when
// CHANGELOG.md describes the version in package.json, and only a release PR
// writes that. A version with no changelog behind it publishes nothing.
//
//   node .changeset/release.mjs <notes-file>
//
// Prints the tag and writes the notes, or prints nothing.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkNote } from './note.mjs';

/** The items of a changelog section, each with its indented lines. */
const itemsOf = (section) =>
  section.split(/^- /m).slice(1).map((item) => item.split(/\n(?! {2}\S)/)[0].replace(/^ {2}/gm, ''));

export function plannedRelease({ version, changelog }) {
  const sections = (changelog ?? '').split(/^## /m).slice(1);
  const section = sections.find((text) => text.split('\n', 1)[0].trim() === version);
  if (section === undefined) return null;
  const items = itemsOf(section);
  if (items.length === 0) throw new Error(`CHANGELOG.md has no notes under ${version}`);
  items.forEach(checkNote);
  return { tag: `v${version}`, notes: section.slice(section.indexOf('\n')).trim() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const changelog = existsSync('CHANGELOG.md') ? readFileSync('CHANGELOG.md', 'utf8') : null;
  const release = plannedRelease({ version, changelog });
  if (release) {
    writeFileSync(process.argv[2], `${release.notes}\n`);
    console.log(release.tag);
  }
}
