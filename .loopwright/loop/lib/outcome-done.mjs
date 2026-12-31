/** What a `done` answer carries, for each role: the part that every role has, and the part of its own. */
import { flag, listOf, objectOf, oneOf, text, words } from './fields.mjs';
import { normalise } from './globs.mjs';

const path = (value, where) => {
  try {
    return { errors: [], value: normalise(value) };
  } catch (error) {
    return { errors: [`${where}: ${error.message}`] };
  }
};

const EVIDENCE = objectOf({ command: text, showed: text });
const CRITERION = objectOf({ id: text, met: flag, ran: text, showed: text });
const GAP = objectOf({ area: text, what: text });
const RULED_OUT = objectOf({ alternative: text, check: text });

const COMMON = { outcome: oneOf('done'), evidence: listOf(EVIDENCE, 1), notChecked: text };

/** The part of each role: its fields, and an example of it that is itself a valid answer. */
export const DONE = {
  planner: { shape: { spec: text, paths: listOf(path, 1) }, example: { spec: '<where the spec is>', paths: ['dir/**'] } },
  coder: { shape: { commits: listOf(text, 1) }, example: { commits: ['<hash>'] } },
  reviewer: {
    shape: { verdict: oneOf('approved', 'changes'), findings: listOf(text), criteria: listOf(CRITERION, 1), personaGaps: listOf(GAP) },
    optional: ['personaGaps'],
    example: { verdict: 'approved', findings: [], criteria: [{ id: 'A1', met: true, ran: '<what you ran>', showed: '<what it showed>' }] },
    rule: 'The verdict is "approved" or "changes". Every criterion of the brief gets an entry, once each, and none that is not in the brief. "approved" needs every one met; "changes" needs a finding or a criterion that is not met. personaGaps is optional: each { "area", "what" } names a persona and what it does not say that would have changed what you found.',
  },
  investigator: {
    shape: { cause: objectOf({ at: text, what: words }), reproduced: flag, ruledOut: listOf(RULED_OUT, 1) },
    example: { cause: { at: '<file:line>', what: '<what is wrong there>' }, reproduced: true, ruledOut: [{ alternative: '<what else it could be>', check: '<how you ruled it out>' }] },
    rule: 'reproduced has to be true: what you cannot reproduce comes back blocked, with waitsFor saying what it waits for. ruledOut is each alternative you checked and how.',
  },
};

/** A cause that was never seen to fail is a guess: the investigation comes back blocked instead. */
const NOT_SEEN = 'answer.reproduced is false: a cause that was not reproduced is a guess, and what cannot be reproduced comes back blocked, with waitsFor saying what it waits for';

/** A verdict has to agree with the criteria beside it. */
function verdictProblems({ verdict, findings = [], criteria = [] }) {
  const unmet = criteria.filter(({ met }) => met === false);
  if (verdict === 'approved' && unmet.length > 0) return [`answer.verdict is approved, but ${unmet.map(({ id }) => id).join(', ')} is not met`];
  if (verdict === 'changes' && findings.length === 0 && unmet.length === 0) return ['answer.verdict is changes, but there is no finding and every criterion is met'];
  return [];
}

/** `{ errors, value }` of a `done` answer for `role`, which has to be a key of `DONE`. */
export function checkDone(input, role) {
  const result = objectOf({ ...COMMON, ...DONE[role].shape }, DONE[role].optional)(input, 'answer');
  const verdict = role === 'reviewer' && !result.bad.some((field) => ['verdict', 'findings', 'criteria'].includes(field)) ? verdictProblems(result.value) : [];
  const unseen = role === 'investigator' && result.value.reproduced === false ? [NOT_SEEN] : [];
  return { errors: [...result.errors, ...verdict, ...unseen], value: result.value };
}
