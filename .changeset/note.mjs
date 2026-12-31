// One release note: what a user gained (feat) or what stopped breaking (fix),
// in one short sentence. README.md in this folder has the rules.
const MAX_WORDS = 12;
const HEADLINE = /^(?:feat|fix): (\S.*)$/;
const DETAIL = /^(?:[a-z]{2}|breaking): \S/;

/** The lines of a note, or an error that says what is wrong with it. */
export function checkNote(text) {
  const lines = text.trim().split(/\r?\n/).map((line) => line.trimEnd());
  const sentence = HEADLINE.exec(lines[0])?.[1];
  if (!sentence) throw new Error(`a release note starts with "feat: " or "fix: ", got "${lines[0]}"`);
  const words = sentence.split(/\s+/).length;
  if (words > MAX_WORDS) throw new Error(`a release note has at most ${MAX_WORDS} words, got ${words}: "${sentence}"`);
  const stray = lines.slice(1).find((line) => !DETAIL.test(line));
  if (stray !== undefined) throw new Error(`only "<language>: " and "breaking: " lines may follow the sentence, got "${stray}"`);
  return lines;
}

/** The note as an item of the changelog. */
export function formatNote(text) {
  const [headline, ...details] = checkNote(text);
  return [`- ${headline}`, ...details.map((line) => `  ${line}`)].join('\n');
}
