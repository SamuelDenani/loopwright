// The other writes of the board adapter: the card of an RFC, its text in the repo, and comments.
import { TrackerError } from '../lib/errors.mjs';
import { repoName } from '../lib/repo.mjs';
import { findByPiece, missing, writeRfc } from '../lib/rfc-folder.mjs';

const SUMMARY_MAX = 300;
const OWN_PREFIX = /^[\w.-]+\/[\w.-]+: /;

export async function createRfc({ ctx, board, url }, { title, body }) {
  const started = ctx.now().getTime();
  const card = await board.createCard({ title: `${repoName(ctx)}: ${title}`, detail: body });
  // The board answers an old card for a title it already has. Taking it over would write over somebody else's work.
  if (!(Date.parse(card.createdAt) >= started)) {
    throw new TrackerError(`The board already has a card with this title: ${card.id} (created ${card.createdAt}). It was not created by this command, so nothing was changed. If it is the card of a run that failed half way, \`tracker write ${card.id} --body-file <file>\` continues from it. Otherwise pick another title.`, 1);
  }
  try {
    await board.editCard(card.id, { labels: ['rfc'] });
  } catch (error) {
    throw new TrackerError(`Created the card ${card.id} (${url}/tasks/${card.id}) but could not label it rfc (${error.message}). Do not create it again: run \`tracker write ${card.id} --body-file <file>\` to go on.`, error.code);
  }
  return `${card.id}\n${url}/tasks/${card.id}`;
}

// The first paragraph that is not a heading, cut to fit on a card.
const summaryOf = (text) => {
  const paragraph = text.split(/\n\s*\n/).map((part) => part.trim()).find((part) => part && !part.startsWith('#')) ?? '';
  return paragraph.length > SUMMARY_MAX ? `${paragraph.slice(0, SUMMARY_MAX - 1)}…` : paragraph;
};

// The files are written before the card is edited: the card's own text is the only copy of the original until original.md exists.
export async function write({ ctx, board }, ref, { body, slug }) {
  const { card } = await board.card(ref);
  const bare = card.title.replace(OWN_PREFIX, '');
  const { slug: name } = writeRfc(ctx.root, { card: card.id, title: bare, slug, original: card.detail ?? '', text: body });
  const dir = `docs/rfcs/${name}`;
  await board.editCard(ref, { detail: [summaryOf(body), `Approved text: ${dir}/rfc.md`].filter(Boolean).join('\n\n') });
  return [`${dir}/original.md`, `${dir}/rfc.md`, `${dir}/index.json`].join('\n');
}

export async function comment({ ctx, board }, ref, { body }) {
  const piece = ref.startsWith('s-');
  const hit = piece ? findByPiece(ctx.root, ref) : null;
  if (piece && !hit) throw missing(ref);
  await board.comment(hit ? hit.index.card : ref, { author: 'loopwright', body, subtaskId: piece ? ref : undefined });
  return `commented on ${ref}`;
}
