/**
 * How a dispatch comes back: one fenced json block with an `outcome`, one of four. Pure: text in,
 * `{ problems, value }` out, so that whatever read the answer from a file, a ledger or anywhere
 * else gets the same verdict. A problem is `{ rule, what }`, the way a refusal prints it.
 */
import { objectOf, oneOf, text } from './fields.mjs';
import { scanFences, unclosedMessage } from './fences.mjs';
import { DONE, checkDone } from './outcome-done.mjs';

export const OUTCOMES = ['done', 'needs-clarification', 'outside-scope', 'blocked'];

// Each outcome but `done` is what an agent says when it cannot finish: `[its fields, the optional ones, an example]`.
const OTHERS = {
  'needs-clarification': [{ question: text }, [], { question: '<what you need to know, and why you cannot go on without it>' }],
  'outside-scope': [{ what: text, belongsTo: text }, ['belongsTo'], { what: '<the work that is not yours>', belongsTo: '<the area that owns it, when one does>' }],
  blocked: [{ waitsFor: text }, [], { waitsFor: '<what has to happen first>' }],
};
const rule = 'answer';

const problemsOf = (errors) => errors.map((what) => ({ rule, what }));

/** `{ problems, value }` of an answer that is already JSON, for `role`. */
export function checkOutcome(answer, role) {
  if (!Object.hasOwn(DONE, role)) return { problems: problemsOf([`role ${JSON.stringify(role)} is none of ${Object.keys(DONE).join(', ')}`]) };
  if (!OUTCOMES.includes(answer?.outcome)) {
    return { problems: problemsOf([`outcome must be one of ${OUTCOMES.join(', ')}; the answer is one JSON object that has it`]) };
  }
  // What a person told the worker directly is in any outcome, and is not part of the shape that agents are given.
  const { toldByPerson, ...rest } = answer;
  const { errors, value } = rest.outcome === 'done'
    ? checkDone(rest, role)
    : objectOf({ outcome: oneOf(rest.outcome), ...OTHERS[rest.outcome][0] }, OTHERS[rest.outcome][1])(rest, 'answer');
  const told = toldByPerson === undefined ? { errors: [] } : text(toldByPerson, 'answer.toldByPerson');
  const all = [...errors, ...told.errors];
  return all.length > 0 ? { problems: problemsOf(all) } : { problems: [], value: told.value === undefined ? value : { ...value, toldByPerson: told.value } };
}

/** `{ problems, value }` of a message that ends an agent's turn: prose around exactly one json block. */
export function readAnswer(message, role) {
  const { blocks: all, unclosed } = scanFences(message);
  if (unclosed !== null) return { problems: problemsOf([unclosedMessage(unclosed)]) };
  const blocks = all.filter(({ language }) => language === 'json').map(({ body }) => body);
  if (blocks.length !== 1) {
    const found = blocks.length === 0 ? 'none' : String(blocks.length);
    // A fence of four spaces of indent or more, as in a nested list, is code to Markdown: say so when that is what hides it.
    const indented = blocks.length === 0 && /^(?: {4,}| {0,3}\t[ \t]*)(?:`{3,}|~{3,})[ \t]*json\b/im.test(message) ? '. A fence indented by 4 spaces or more, or by a tab, is code: put it at the start of the line' : '';
    return { problems: problemsOf([`the answer holds exactly one json block, fenced as \`\`\`json, and this has ${found}${indented}`]) };
  }
  try {
    return checkOutcome(JSON.parse(blocks[0]), role);
  } catch (error) {
    return { problems: problemsOf([`the json block is not JSON: ${error.message}`]) };
  }
}

/** The shape to answer in, for one role: only the fields that it has to send, each example a valid answer. */
export function answerShape(role) {
  const done = DONE[role];
  const evidence = [{ command: '<what you ran>', showed: '<what it showed>' }];
  const example = (outcome, fields) => JSON.stringify({ outcome, ...fields });
  return [
    'End with one block fenced as ```json, and no other json block. Prose before it is fine. "outcome" is one of four:',
    '',
    `- done, when you did what the brief asks: ${example('done', { evidence, notChecked: '<what you did not check>', ...done.example })}`,
    ...Object.entries(OTHERS).map(([name, [, , fields]]) => `- ${name}: ${example(name, fields)}`),
    '',
    'evidence is each command you ran and what it showed, at least one. notChecked says what you did not check; if that is nothing, say how you know.',
    ...(done.rule ? [done.rule] : []),
  ].join('\n');
}
