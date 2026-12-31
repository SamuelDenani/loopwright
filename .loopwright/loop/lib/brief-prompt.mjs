/** The text of a dispatch: the persona, then what is true beyond its area, then the brief and the shape to answer in. */
import { BREAKS, oneLine } from './fields.mjs';
import { answerShape } from './outcome.mjs';
import { shown } from './ledger/ids.mjs';

// What a role is, and what its paths are for. Only a coder writes.
const ROLE_LINE = {
  coder: 'You are the coder of this task.',
  reviewer: 'You are the reviewer of this task.',
  planner: 'You are the planner of this task. You change no code.',
  investigator: 'You are the investigator of this task. You change no code.',
};
const PATHS = {
  coder: 'Paths: change nothing outside them.',
  reviewer: 'Paths: what is under review.',
  planner: 'Paths: what the plan covers.',
  investigator: 'Paths: where to start looking.',
};
const SCOPE = { step: 'Scope: step, the work named above and nothing else.', branch: 'Scope: branch, the whole branch against every criterion.' };

const list = (items) => items.map((item) => `- ${item}`);
// A fact of the map is one line here, whatever it holds, so that it cannot start a part of the prompt.
const flat = oneLine;
const seen = ({ evidence }) => (evidence ? ` (${flat(evidence)})` : '');
const section = (title, lines) => (lines.length > 0 ? [`## ${title}`, '', ...lines, ''] : []);
export const blocks = (...parts) => parts.filter((part) => part.length > 0).flatMap((part) => [...part, '']).slice(0, -1);
/** Text that may have lines: each one is quoted, so that no heading or fence in it is a part of the prompt. Every kind of line break is one first, since a renderer takes any of them for one. */
export const quote = (label, text) => [label, ...text.replace(BREAKS, '\n').split('\n').map((one) => (one === '' ? '>' : `> ${one}`))];

/** What an area says of itself and of how it relates to the others, and what the lead area says about it. */
function otherArea(id, { map, area }) {
  const own = map.areas.find((one) => one.id === id) ?? {};
  const named = (map.areas.find((one) => one.id === area)?.relations ?? []).filter(({ to }) => to === id).map((relation) => ({ ...relation, from: area }));
  const relations = [...(own.relations ?? []).map((relation) => ({ ...relation, from: id })), ...named];
  return [
    `### ${flat(id)}`,
    '',
    ...blocks(
      own.does ? [flat(own.does)] : [],
      list([
        ...(own.rules ?? []).map((one) => `Rule: ${flat(one.rule)}${seen(one)}`),
        ...relations.map((one) => `${flat(one.from)} ${flat(one.type)} ${flat(one.to)}: ${flat(one.detail)}${seen(one)}`),
      ]),
    ),
    '',
  ];
}

const repoFacts = ({ never = [], offLimits = [] }) => [
  never.length > 0 ? ['The person who owns this repo says these are never to happen:', ...list(never.map(flat))] : [],
  offLimits.length > 0
    ? ['Off limits, whatever the brief says: nothing there is written, and reading it is fine.', ...list(offLimits.map(({ path, why }) => `${flat(path)}: ${flat(why)}`))]
    : [],
];

const findingLines = (finding) => (Array.isArray(finding) && finding.length > 1 ? ['Findings:', ...list(finding)] : [`Finding: ${[finding].flat()[0]}`]);

/** What each role's brief says of its own work: the step or the fix and its cause, the symptom, or what is reviewed. */
const workLines = ({ step, fix, finding, cause, symptom, reviews, scope, diff }) => [
  step ? quote(`Step ${step.n} of ${step.of}:`, step.text) : [],
  fix ? quote('Fix:', fix) : [],
  finding ? findingLines(finding) : [],
  cause ? [`Cause: ${cause.at}: ${cause.what}`] : [],
  symptom ? quote('Symptom:', symptom) : [],
  reviews ? ['Reviews:', ...list(reviews)] : [],
  scope ? [SCOPE[scope]] : [],
  diff ? quote('The diff:', diff) : [],
];

function briefLines(brief, name) {
  const { role, task, title, paths, readFirst, criteria, outside, done } = brief;
  return blocks(
    [ROLE_LINE[role]],
    [`Task ${shown(task)}: ${title}`],
    ...workLines(brief),
    role === 'coder' ? [`Commit as ${name}: git -c author.name="loopwright/${name}" commit. The e-mail stays the person's own.`] : [],
    [PATHS[role], ...list(paths)],
    readFirst.length > 0 ? ['Read first:', ...list(readFirst)] : [],
    ['Criteria:', ...criteria.flatMap((one) => [`- ${one.id}`, `  Action: ${one.action}`, `  Effect: ${one.effect}`, `  Check: ${one.check}`])],
    ['Outside your scope:', ...(outside.length > 0 ? list(outside) : ['- Nothing is named. Anything the paths do not cover is not yours.'])],
    [`Done when: ${done}`],
  );
}

/**
 * The prompt, from `{ brief, area, others, map, persona, name, commands, shortcuts }`: the parts
 * of `checkBrief`, the map, the text and name of the persona, and the output of `loop commands` and
 * `loop shortcuts`. In that order: the persona first, since a dispatch is that person at work.
 * `ledger` is the blocks of lines that a ledger knows of this work (see ledger/prompt-facts.mjs): none for `loop brief`.
 */
export function promptOf({ brief, area, others, map, persona, name, commands, shortcuts, ledger = [] }) {
  const beyond = others.flatMap((id) => otherArea(id, { map, area }));
  return [
    persona.trimEnd(), '',
    ...section('What is true of the other areas this work touches', beyond.slice(0, -1)),
    ...section('This repo', blocks(...repoFacts(map), ['### Commands', '', commands.trimEnd()], ['### Shortcuts', '', shortcuts.trimEnd()])),
    ...section('Your brief', briefLines(brief, name)),
    ...section('What the ledger records', blocks(...ledger)),
    ...section('How to answer', [answerShape(brief.role)]),
  ].join('\n').replace(/\r\n?/g, '\n').trimEnd().concat('\n');
}
