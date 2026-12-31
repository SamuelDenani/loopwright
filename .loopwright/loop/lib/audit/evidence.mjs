/** A rule or a relation points at a line and holds what it saw there. The line is still there, or moved, or gone. */
import { readText } from '../persona-files.mjs';

const SHAPE = /^(.+):(\d+)$/;

/** `{}` when the line holds, `{ movedTo }` when what it saw is elsewhere in the file, or `{ gone }` with the reason. */
function look(root, { evidence, saw }) {
  const [, path, number] = SHAPE.exec(evidence) ?? [];
  if (path === undefined) return { gone: `${evidence} is not path:line` };
  const text = readText(root, path);
  if (text === null) return { gone: `${path} is not there any more` };
  const lines = text.split('\n').map((line) => line.trim());
  if (lines[Number(number) - 1] === saw) return {};
  const at = lines.flatMap((line, index) => (line === saw ? [index + 1] : [])).sort((a, b) => Math.abs(a - number) - Math.abs(b - number))[0];
  return at === undefined ? { gone: `its line, \`${saw}\`, is not in the file any more` } : { movedTo: `${path}:${at}` };
}

/** The items of one kind of record of an area: a rule or a relation. */
function itemsOf(root, area, records, { kind, subject }) {
  return records.filter((one) => typeof one.evidence === 'string' && typeof one.saw === 'string').flatMap((one) => {
    const found = look(root, one);
    const who = `${subject(one)} (${one.evidence})`;
    if (found.gone) return [{ kind, area, what: `${who} is gone: ${found.gone}`, fix: `loop onboard refresh ${area}` }];
    return found.movedTo ? [{ note: true, kind: 'moved', area, what: `${who} moved from ${one.evidence} to ${found.movedTo}. It is no problem on its own` }] : [];
  });
}

const RULE = { kind: 'rule', subject: ({ rule }) => `"${rule}"` };
const RELATION = { kind: 'relation', subject: ({ to }) => `the relation to ${to}` };

export const evidenceItems = (root, map) => (map.areas ?? []).flatMap((area) => [
  ...itemsOf(root, area.id, area.rules ?? [], RULE),
  ...itemsOf(root, area.id, area.relations ?? [], RELATION),
]);
