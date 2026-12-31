/**
 * Splits a shell line into the commands it would run, each as its words with the quotes taken off.
 * It goes into $(...) and backticks (also inside double quotes), <(...) and subshells, so that
 * `echo "$(agentop session kill x)"` yields the `agentop` command. It reads what is written, never what a
 * variable, a glob or a brace expansion would make of it: `a=agentop; $a x` is `$a x` here.
 * The body of a heredoc is text: it is put as one word after its `<<`, for whoever wants to read it (a shell fed by it).
 * Odd input never throws, except a nesting thousands deep, which overflows the stack: the caller catches that.
 */
const SEPARATORS = new Set([';', '&', '|', '\n', '(', ')']);

const append = (cur, text) => {
  cur.word = (cur.word ?? '') + text;
};
const endWord = (cur) => {
  if (cur.word !== null) cur.words.push(cur.word);
  cur.word = null;
};
function endCommand(st, cur) {
  endWord(cur);
  if (cur.words.length) st.out.push(cur.words);
  cur.words = [];
}

const oneOf = (chars, c) => c !== undefined && chars.includes(c);
// The & of `2>&1` and `<&3` belongs to the redirection, and must not start a command.
const isSeparator = (s, i) => SEPARATORS.has(s[i]) && !(s[i] === '&' && oneOf('<>', s[i - 1]));

function singleQuoted(st, cur) {
  const end = st.s.indexOf("'", st.i + 1);
  append(cur, st.s.slice(st.i + 1, end === -1 ? undefined : end));
  st.i = end === -1 ? st.s.length : end + 1;
}

function backticks(st, cur) {
  let end = st.i + 1;
  while (end < st.s.length && st.s[end] !== '`') end += st.s[end] === '\\' ? 2 : 1;
  const inner = st.s.slice(st.i + 1, end).replace(/\\([`\\$])/g, '$1');
  st.out.push(...shellCommands(inner));
  append(cur, '');
  st.i = end + 1;
}

// In double quotes a backslash only escapes these.
const ESCAPABLE = '$`"\\\n';

function doubleStep(st, cur) {
  const c = st.s[st.i];
  const next = st.s[st.i + 1];
  if (c === '`') return backticks(st, cur);
  if (c === '$' && next === '(') {
    st.i += 2;
    return scan(st, true);
  }
  if (c === '\\' && oneOf(ESCAPABLE, next)) {
    if (next !== '\n') append(cur, next);
    st.i += 2;
    return undefined;
  }
  append(cur, c);
  st.i++;
  return undefined;
}

function doubleQuoted(st, cur) {
  append(cur, '');
  st.i++;
  while (st.i < st.s.length && st.s[st.i] !== '"') doubleStep(st, cur);
  st.i++;
}

function escaped(st, cur) {
  const next = st.s[st.i + 1];
  if (next !== undefined && next !== '\n') append(cur, next);
  st.i += 2;
}

function plain(st, cur) {
  const c = st.s[st.i];
  if (c === ' ' || c === '\t') endWord(cur);
  else append(cur, c);
  st.i++;
}

const PARTS = { "'": singleQuoted, '"': doubleQuoted, '`': backticks, '\\': escaped };
const readPart = (st, cur) => (PARTS[st.s[st.i]] ?? plain)(st, cur);

// `<<[-] WORD`, `<<[-] 'WORD'` or `<<[-] "WORD"`. The body comes after the next line break.
const DELIMITER = /^-?[ \t]*(?:'([^']*)'|"([^"]*)"|\\?([^\s;&|()<>]+))/;

function heredoc(st, cur) {
  if (st.s[st.i + 2] === '<') {
    st.i += 3;
    return append(cur, '<<<');
  }
  st.i += 2;
  endWord(cur);
  cur.words.push('<<');
  const found = DELIMITER.exec(st.s.slice(st.i));
  if (!found) return undefined;
  st.i += found[0].length;
  cur.bodies.push({ delim: found[1] ?? found[2] ?? found[3], words: cur.words, at: cur.words.length });
}

function readBody(st, delim) {
  const lines = [];
  while (st.i < st.s.length) {
    const end = st.s.indexOf('\n', st.i);
    const line = st.s.slice(st.i, end === -1 ? undefined : end);
    st.i = end === -1 ? st.s.length : end + 1;
    if (line.trim() === delim) break;
    lines.push(line);
  }
  return lines.join('\n');
}

// Read in order, put in from the last, so that an earlier place does not move.
function readBodies(st, cur) {
  const read = cur.bodies.splice(0).map((body) => ({ ...body, text: readBody(st, body.delim) }));
  for (const { words, at, text } of read.reverse()) words.splice(at, 0, text);
}

function step(st, cur) {
  const c = st.s[st.i];
  if (isSeparator(st.s, st.i)) {
    st.i++;
    endCommand(st, cur);
    if (c === '\n') readBodies(st, cur);
  } else if (c === '#' && cur.word === null) {
    const end = st.s.indexOf('\n', st.i);
    st.i = end === -1 ? st.s.length : end;
  } else if (st.s.startsWith('<<', st.i)) heredoc(st, cur);
  else readPart(st, cur);
}

// `nested`: stop at the `)` that closes a $( ) that the caller already opened.
function scan(st, nested) {
  const cur = { words: [], word: null, bodies: [], depth: 0 };
  while (st.i < st.s.length) {
    const c = st.s[st.i];
    if (c === ')' && nested && cur.depth === 0) {
      st.i++;
      break;
    }
    cur.depth += c === '(' ? 1 : c === ')' ? -1 : 0;
    step(st, cur);
  }
  endCommand(st, cur);
}

/** The commands of `text`, in the order they are written, each as an array of words. */
export function shellCommands(text) {
  const st = { s: text, i: 0, out: [] };
  scan(st, false);
  return st.out;
}
