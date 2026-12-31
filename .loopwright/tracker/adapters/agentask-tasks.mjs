// add-task on the board. Every step can be run again: pieces are adopted by title before a new one is made.
import { TrackerError } from '../lib/errors.mjs';
import { defaultBranch } from '../lib/pulls.mjs';
import { addTask as writeTask, findByCard, setLanding } from '../lib/rfc-folder.mjs';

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

function checked(ref, folder, pieces, blockedBy) {
  if (!folder) {
    throw new TrackerError(`No RFC folder holds ${ref} in this checkout. Run \`tracker write ${ref} --body-file <file>\` first, or check out the branch that carries the RFC.`, 1);
  }
  const unknown = blockedBy.find((id) => !pieces.some((piece) => piece.id === id));
  if (unknown) throw new TrackerError(`${unknown} is not a piece of ${ref} on the board, so it cannot block a task. Check --blocked-by.`, 1);
}

export async function addTask(env, ref, { title, body, blockedBy, labels }) {
  const { ctx, board, url } = env;
  const folder = findByCard(ctx.root, ref);
  const { card, pieces } = await board.card(ref);
  checked(ref, folder, pieces, blockedBy);
  const landing = await ensureLanding(env, card, pieces, folder);
  const indexed = folder.index.tasks;
  const adopted = pieces.find((piece) => piece.title === title && piece.id !== landing && !indexed.some((task) => task.ref === piece.id));
  const id = indexed.find((task) => task.title === title)?.ref ?? adopted?.id ?? (await board.addPiece(ref, title));
  const { file } = writeTask(ctx.root, folder.slug, { ref: id, title, text: body, blockedBy, labels });
  await board.editPiece(ref, id, { notes: textOf(folder.slug, file), blockedBy });
  await board.editPiece(ref, landing, { blockedBy: findByCard(ctx.root, ref).index.tasks.map((task) => task.ref) });
  return `${id}\n${url}/tasks/${ref}`;
}
