/** What `loop paths` says, in words, as lines: what it found first, and one `REFUSED` for each thing that makes the task wait. */
import { shown } from './ids.mjs';

const nameOf = (own) => ({ rfc, id }) => (rfc === own ? shown(id) : `RFC ${rfc} ${shown(id)}`);

/** The lines about the declared paths. */
export function planLines(found) {
  const head = found.source === 'plan'
    ? `${shown(found.task)} ${found.title}: the plan ${found.plan} says`
    : `${shown(found.task)} ${found.title}: no plan has come back, so these are the paths it was registered with`;
  return [
    head,
    ...(found.paths.length === 0 ? ['  (no paths: it touches everything)'] : found.paths.map((path) => `  ${path}`)),
    ...(found.added.length > 0 ? [`The plan added: ${found.added.join(', ')}`] : []),
    ...found.forced.map(({ over, said }) => `Forced over ${shown(over)}: "${said}"`),
  ];
}

/** One line for each task that waits for this one, since this one went first. */
export const goesLines = (found, own) => found.goes.map(({ with: other, ours, theirs }) => `Goes on: ${nameOf(own)(other)} waits for ${shown(found.task)}: its ${theirs} meets ${ours} of ${shown(found.task)}`);

/** `[{ rule, what }]` for each clash of the declared paths. */
export function clashProblems(found, own) {
  const name = nameOf(own);
  return found.clashes.map(({ with: other, ours, theirs }) => ({ rule: 'paths', what: `${shown(found.task)} waits for ${name(other)}, which runs: its ${ours} meets ${theirs} of ${name(other)}` }));
}

/** The lines and the problems of a real diff. */
export function diffLines(judged, { base, files, own, id }) {
  const name = nameOf(own);
  const next = ({ with: other, status }) => (status === 'running'
    ? `it waits for ${name(other)} to merge, then updates onto it and is reviewed again as merged`
    : 'update onto it and review again as merged');
  return {
    lines: [
      `Changed against ${base}: ${files} file${files === 1 ? '' : 's'}`,
      ...(judged.outside.length > 0 ? [`Outside what ${shown(id)} declared:`, ...judged.outside.map((file) => `  ${file}`)] : []),
      ...(judged.regenerate.length > 0 ? ['Regenerate after updating, never merge by hand:', ...judged.regenerate.map(({ file, by }) => `  ${file} (${by.length > 0 ? `changed by ${by.map(name).join(', ')}` : `changed on ${base}`} too)`)] : []),
    ],
    goes: judged.waiting.map(({ with: other, files }) => `Goes on: ${name(other)} waits for ${shown(id)}, in ${files.join(', ')}`),
    problems: judged.collisions.map((one) => ({
      rule: 'paths',
      what: `${shown(id)} collides with ${name(one.with)}, ${one.status === 'running' ? 'which runs' : 'merged and not in this branch yet'}, in ${one.files.join(', ')}: ${next(one)}`,
    })),
  };
}
