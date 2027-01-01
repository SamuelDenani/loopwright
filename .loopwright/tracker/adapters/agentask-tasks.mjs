// add-task on the board. Every step can be run again: pieces are adopted by title before a new one is made.
import { TrackerError } from '../lib/errors.mjs';
import { defaultBranch } from '../lib/pulls.mjs';
import { repoName } from '../lib/repo.mjs';
import { addTask as writeTask, findByCard, readText, setLanding, setMirror } from '../lib/rfc-folder.mjs';
import { summaryOf } from './agentask-write.mjs';
import { mirrorIssue, ready, record } from './mirror.mjs';

const textOf = (slug, file) => `Approved text: docs/rfcs/${slug}/${file}`;

// The piece that the card lands through. It exists before the first task, so the card never holds only finished pieces.
async function ensureLanding({ ctx, board }, card, pieces, folder) {
  const known = folder.index.landing;
  if (known && pieces.some((piece) => piece.id === known)) return known;
  const title = `Land on ${await defaultBranch(ctx)}`;
  const indexed = folder.index.tasks.map((task) => task.ref);
  const id = pieces.find((piece) => piece.title === title && !indexed.includes(piece.id))?.id ?? (await board.addPiece(card.id, title));
  setLanding(ctx.root, folder.slug, id);
  return id;
}

const stored = (root, ref) => {
  try {
    return readText(root, ref);
  } catch {
    return null;
  }
};

// The same title is the same task, so a repeat of the same text carries on; another text is a different task with a clashing name.
function repeated(ctx, ref, folder, pieces, { title, body }) {
  const same = folder.index.tasks.find((task) => task.title === title);
  if (!same) return undefined;
  const where = `docs/rfcs/${folder.slug}/${same.file}`;
  if (!pieces.some((piece) => piece.id === same.ref)) {
    throw new TrackerError(`${same.ref} (${where}) is in the index but no longer on the card ${ref} on the board, so nothing was changed. Check the board. To start the task again, remove its entry from index.json and its file, then run this command again.`, 1);
  }
  const text = stored(ctx.root, same.ref);
  if (text !== null && text !== body) {
    throw new TrackerError(`A task titled "${title}" is already ${same.ref} (${where}) with a different text, so nothing was changed. Pick another title, or edit that file.`, 1);
  }
  return same.ref;
}

function checked(ref, folder, pieces, blockedBy) {
  if (!folder) {
    throw new TrackerError(`No RFC folder holds ${ref} in this checkout. Run \`tracker write ${ref} --body-file <file>\` first, or check out the branch that carries the RFC.`, 1);
  }
  const unknown = blockedBy.find((id) => !pieces.some((piece) => piece.id === id));
  if (unknown) throw new TrackerError(`${unknown} is not a piece of ${ref} on the board, so it cannot block a task. Check --blocked-by.`, 1);
  if (blockedBy.includes(folder.index.landing)) throw new TrackerError(`${folder.index.landing} is the landing piece: it waits for every task, so no task can wait for it. Check --blocked-by.`, 1);
}

export async function addTask(env, ref, { title: given, body, blockedBy, labels }) {
  const { ctx, board, url } = env;
  const title = given.trim();
  const folder = findByCard(ctx.root, ref);
  const { card, pieces } = await board.card(ref);
  checked(ref, folder, pieces, blockedBy);
  // An RFC keeps the mode it started with: a recorded issue means the mirror, whatever the settings say now.
  const mirrors = Boolean(folder.index.issue);
  if (mirrors) await ready(env, folder);
  const landing = await ensureLanding(env, card, pieces, folder);
  const indexed = folder.index.tasks;
  const adopted = pieces.find((piece) => piece.title === title && piece.id !== landing && !indexed.some((task) => task.ref === piece.id));
  const id = repeated(ctx, ref, folder, pieces, { title, body }) ?? adopted?.id ?? (await board.addPiece(ref, title));
  const { file } = writeTask(ctx.root, folder.slug, { ref: id, title, text: body, blockedBy, labels });
  await board.editPiece(ref, id, { notes: textOf(folder.slug, file), blockedBy });
  const held = pieces.find((piece) => piece.id === landing)?.blockedBy ?? [];
  const tasks = findByCard(ctx.root, ref).index.tasks.map((task) => task.ref);
  await board.editPiece(ref, landing, { blockedBy: [...new Set([...held, ...tasks])] });
  if (!mirrors) return `${id}\n${url}/tasks/${ref}`;
  const note = { written: `The piece ${id} and docs/rfcs/${folder.slug}/${file} are written`, again: `tracker add-task ${ref} --title "${title}" --body-file <file>` };
  const made = await mirrorIssue(env, {
    label: 'task', labels, title, summary: summaryOf(body), path: `docs/rfcs/${folder.slug}/${file}`, ref: id, since: card.createdAt, parent: folder.index.issue, ...note,
  });
  record(made, note, () => setMirror(ctx.root, folder.slug, id, { issues: folder.index.issues ?? repoName(ctx), issue: made.number }));
  return `${id}\n${url}/tasks/${ref}\n${made.url}`;
}
