// The other writes of the board adapter: the card of an RFC, its text in the repo, and comments.
import { BoardRefusal, checkVersion, safe } from '../lib/board.mjs';
import { TrackerError } from '../lib/errors.mjs';
import { repoName } from '../lib/repo.mjs';
import { findByCard, findByPiece, missing, setMirror, writeRfc } from '../lib/rfc-folder.mjs';
import { mirrorIssue, ready, record } from './mirror.mjs';

// The one name this adapter writes comments under, and the only one it will edit.
export const AUTHOR = 'loopwright';
const SUMMARY_MAX = 300;
const OWN_PREFIX = /^([\w.-]+\/[\w.-]+): /;

const taken = (card) =>
  new TrackerError(`The board already has a card with this title: ${card.id}. It was not created by this command, so nothing was changed. If it is the card of a run that failed half way, \`tracker write ${card.id} --body-file <file>\` continues from it. Otherwise pick another title.`, 1);

// The board answers an old card for a title it already has, so a card is looked up before a title is used.
async function cardTitled(board, title) {
  try {
    return (await board.card(title)).card;
  } catch (error) {
    if (error instanceof BoardRefusal && error.status === 404) return null;
    throw error;
  }
}

export async function createRfc({ ctx, board, url }, { title, body }) {
  checkVersion(await board.version());
  const full = `${repoName(ctx)}: ${title.trim()}`;
  const old = await cardTitled(board, full);
  if (old) throw taken(old);
  const card = await board.createCard({ title: full, detail: body });
  // Somebody may have taken the title between the look and the write: the board then answers their card, with their text.
  if (card.detail !== body.trim()) throw taken(card);
  try {
    await board.editCard(card.id, { labels: ['rfc'] });
  } catch (error) {
    throw new TrackerError(`Created the card ${card.id} (${url}/tasks/${card.id}) but could not label it rfc (${error.message}). Do not create it again: run \`tracker write ${card.id} --body-file <file>\` to go on.`, error.code);
  }
  return `${card.id}\n${url}/tasks/${card.id}`;
}

// The first paragraph that is not a heading, cut to fit on a card.
export const summaryOf = (text) => {
  const paragraph = text.split(/\n\s*\n/).map((part) => part.trim()).find((part) => part && !part.startsWith('#')) ?? '';
  return paragraph.length > SUMMARY_MAX ? `${paragraph.slice(0, SUMMARY_MAX - 1)}…` : paragraph;
};

// A card of another repository, or one that points at text this checkout does not have, is not ours to write over.
function ownCard(ctx, card) {
  const prefix = OWN_PREFIX.exec(card.title)?.[1];
  if (prefix && prefix.toLowerCase() !== repoName(ctx).toLowerCase()) {
    throw new TrackerError(`The card ${card.id} belongs to ${prefix}, not to this repository. Run this command from a clone of ${prefix}.`, 1);
  }
  if (!findByCard(ctx.root, card.id) && /Approved text: docs\/rfcs\//.test(card.detail ?? '')) {
    throw new TrackerError(`The card ${card.id} says its approved text is in the repo, but this checkout has no folder for it, and writing now would start a second one. The text lives on the branch that carries the RFC: check that branch out, then try again.`, 1);
  }
}

// The files are written before the card is edited: the card's own text is the only copy of the original until original.md exists.
export async function write(env, ref, { body, slug }) {
  const { ctx, board } = env;
  const { card } = await board.card(ref);
  ownCard(ctx, card);
  const folder = findByCard(ctx.root, card.id);
  // An RFC keeps the mode it started with: a recorded issue means the mirror, whatever the settings say now.
  const mirrors = env.mirrored || folder?.index.issue;
  if (mirrors) await ready(env, folder);
  const bare = card.title.replace(OWN_PREFIX, '');
  const { slug: name } = writeRfc(ctx.root, { card: card.id, title: bare, slug, original: card.detail ?? '', text: body });
  const dir = `docs/rfcs/${name}`;
  const labels = [...new Set([...(Array.isArray(card.labels) ? card.labels : []), 'rfc'])];
  await board.editCard(ref, { detail: [summaryOf(body), `Approved text: ${dir}/rfc.md`].filter(Boolean).join('\n\n'), labels });
  const files = [`${dir}/original.md`, `${dir}/rfc.md`, `${dir}/index.json`];
  if (!mirrors || (folder?.index.issue && folder.index.issues?.toLowerCase() === repoName(ctx).toLowerCase())) return files.join('\n');
  const note = { written: `The card ${card.id} and ${dir}/ are written`, again: `tracker write ${card.id} --body-file <file>` };
  const made = await mirrorIssue(env, { label: 'rfc', title: bare, summary: summaryOf(body), path: `${dir}/rfc.md`, ref: card.id, since: card.createdAt, ...note });
  record(made, note, () => setMirror(ctx.root, name, null, { issues: repoName(ctx), issue: made.number }));
  return [...files, made.url].join('\n');
}

// A comment id is the board's, and the board does not tie it to a card: check that it is this ref's own before overwriting it.
async function own(board, cardRef, ref, id) {
  const found = (await board.card(cardRef)).comments.find((c) => c.id === id);
  if (found && found.author !== AUTHOR) {
    throw new TrackerError(`Comment ${JSON.stringify(id)} was written by "${safe(found.author)}", not by ${AUTHOR}, so nothing was edited. Only comments posted by this command can be replaced.`, 1);
  }
  if (found && (found.subtaskId ?? null) === (ref === cardRef ? null : ref)) return;
  throw new TrackerError(`${JSON.stringify(id)} is not a comment of ${ref} on the board, so nothing was edited. Check the id: it is the first line printed when the comment was posted.`, 1);
}

// What is known without the board: the card of the comment, and the piece when it is on one.
export async function resolveComment({ ctx }, ref, { body, replace }) {
  const piece = ref.startsWith('s-');
  const hit = piece ? findByPiece(ctx.root, ref) : null;
  if (piece && !hit) throw missing(ref);
  return { card: hit ? hit.index.card : ref, piece: piece ? ref : null, landing: null, args: { body, replace } };
}

// A replay may follow a first try whose answer was lost: a comment of ours with this text, not older than the entry, is that first try.
const posted = (read, { piece, at, args }) => read.comments.find((found) =>
  found.author === AUTHOR && found.body?.trim() === args.body.trim() && (found.subtaskId ?? null) === piece && !(Date.parse(found.createdAt) < Date.parse(at)));

// Line one is the comment's id, to hand back as --replace; line two the address of the card.
export async function comment({ board, url }, entry, { replayed = false } = {}) {
  const { card, piece, args: { body, replace } } = entry;
  let id = replace;
  if (replace === undefined) id = (replayed && posted(await board.card(card), entry))?.id ?? (await board.comment(card, { author: AUTHOR, body, subtaskId: piece ?? undefined }));
  else {
    await own(board, card, piece ?? card, replace);
    await board.editComment(card, replace, body);
  }
  return `${id}\n${url}/tasks/${card}`;
}
