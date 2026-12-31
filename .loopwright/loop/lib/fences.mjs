/** The fenced blocks of a message, as Markdown reads them, so that what the agent sees and what the CLI sees is the same. */
const OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

/**
 * `{ blocks: [{ language, body, line }], unclosed }`. A fence is up to three spaces of indent and a
 * run of three or more backticks or tildes; the same character, at least as long, closes it. What is
 * inside it is text, even if it looks like a fence, so only top-level blocks are found: a fence in a
 * quote or a list item is indented or quoted, and a quoted example sits inside a longer fence.
 * `unclosed` is the line where a fence that never closes starts, or null.
 */
export function scanFences(message) {
  const blocks = [];
  let open = null;
  message.replace(/\r\n?/g, '\n').split('\n').forEach((text, at) => {
    if (open === null) {
      const start = OPEN.exec(text);
      // A backtick fence has no backtick in its info: `json` on one line is code, not a fence.
      if (start && !(start[1][0] === '`' && start[2].includes('`'))) open = { mark: start[1][0], size: start[1].length, language: start[2].trim().split(/\s+/)[0].toLowerCase(), body: [], line: at + 1 };
      return;
    }
    const close = CLOSE.exec(text);
    if (close && close[1][0] === open.mark && close[1].length >= open.size) {
      blocks.push({ language: open.language, body: open.body.join('\n'), line: open.line });
      open = null;
    } else open.body.push(text);
  });
  return { blocks, unclosed: open?.line ?? null };
}

export const unclosedMessage = (line) => `a fence that never closes, from line ${line}`;
