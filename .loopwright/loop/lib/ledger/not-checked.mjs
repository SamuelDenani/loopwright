/** What coders and reviewers said they did not check. */

/** `[{ text, one }]`: each line that these dispatches said it did not check, once, with the first dispatch that said it. Only a dispatch that came back done said anything. */
export function notCheckedOf(dispatches) {
  const seen = new Set();
  return dispatches.filter((one) => ['coder', 'reviewer'].includes(one.role) && one.returned?.answer.outcome === 'done').flatMap((one) => (
    one.returned.answer.notChecked.split(/\r?\n/).map((text) => text.trim().replace(/^[-*]\s+/, '')).filter(Boolean).map((text) => ({ text, one }))
  )).filter(({ text }) => !seen.has(text) && seen.add(text));
}
