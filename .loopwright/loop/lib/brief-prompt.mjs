/** The text of a dispatch: the persona, then what is true beyond its area, then the brief and the shape to answer in. */
import { answerShape } from './outcome.mjs';

const list = (items) => items.map((item) => `- ${item}`);
const seen = ({ evidence }) => (evidence ? ` (${evidence})` : '');
const section = (title, lines) => (lines.length > 0 ? [`## ${title}`, '', ...lines, ''] : []);
const blocks = (...parts) => parts.filter((part) => part.length > 0).flatMap((part) => [...part, '']).slice(0, -1);

/** What an area says of itself and of how it relates to the others, and what the lead area says about it. */
function otherArea(id, { map, area }) {
  const own = map.areas.find((one) => one.id === id) ?? {};
  const named = (map.areas.find((one) => one.id === area)?.relations ?? []).filter(({ to }) => to === id).map((relation) => ({ ...relation, from: area }));
  const relations = [...(own.relations ?? []).map((relation) => ({ ...relation, from: id })), ...named];
  return [
    `### ${id}`,
    '',
    ...blocks(
      own.does ? [own.does] : [],
      list([
        ...(own.rules ?? []).map((one) => `Rule: ${one.rule}${seen(one)}`),
        ...relations.map((one) => `${one.from} ${one.type} ${one.to}: ${one.detail}${seen(one)}`),
      ]),
    ),
    '',
  ];
}

const repoFacts = ({ never = [], offLimits = [] }) => [
  never.length > 0 ? ['The person who owns this repo says these are never to happen:', ...list(never)] : [],
  offLimits.length > 0 ? ['Off limits, whatever the brief says:', ...list(offLimits.map(({ path, why }) => `${path}: ${why}`))] : [],
];

function briefLines(brief, name) {
  const { role, task, title, step, reviews, diff, paths, readFirst, criteria, outside, done } = brief;
  return blocks(
    [
      `Task #${task}: ${title}`,
      ...(step ? [`Step ${step.n} of ${step.of}: ${step.text}`] : []),
      ...(reviews ? [`You review: ${reviews.join('; ')}`, `The diff: ${diff}`] : []),
      ...(role === 'coder' ? [`Commit as ${name}: git -c author.name="loopwright/${name}" commit. The e-mail stays the person's own.`] : []),
    ],
    ['Paths:', ...list(paths)],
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
 */
export function promptOf({ brief, area, others, map, persona, name, commands, shortcuts }) {
  const beyond = others.flatMap((id) => otherArea(id, { map, area }));
  return [
    persona.trimEnd(), '',
    ...section('What is true of the other areas this work touches', beyond.slice(0, -1)),
    ...section('This repo', blocks(...repoFacts(map), ['### Commands', '', commands.trimEnd()], ['### Shortcuts', '', shortcuts.trimEnd()])),
    ...section('Your brief', briefLines(brief, name)),
    ...section('How to answer', [answerShape(brief.role)]),
  ].join('\n').trimEnd().concat('\n');
}
