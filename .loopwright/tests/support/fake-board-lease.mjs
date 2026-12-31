// The lease of a card, and its links. The lease runs on the fake's own clock.
import { find, ok, refuse, reservedName, reservedRefusal } from './fake-board-shared.mjs';

const DEFAULT_LEASE_MS = 30 * 60 * 1000;

function release(entry, by, held) {
  if (held && held.by !== by) return refuse(409, { reason: 'other', heldBy: held.by });
  delete entry.card.claim;
  return ok();
}

// The holder, or the refusal for a name that is not one.
function holder(by) {
  if (reservedName(by)) return reservedRefusal(by);
  return by ? null : refuse(409, { reason: 'no_actor' });
}

export function claim({ book, ref, body }) {
  const entry = find(book, ref);
  if (!entry) return refuse(404, { reason: 'no_such_task' });
  const by = typeof body.by === 'string' ? body.by.trim() : '';
  const refused = holder(by);
  if (refused) return refused;
  const held = entry.card.claim;
  if (body.release === true) return release(entry, by, held);
  const now = book.now();
  if (held && held.by !== by && Date.parse(held.expiresAt) > now) return refuse(409, { reason: 'held', heldBy: held.by, until: held.expiresAt });
  const leaseMs = body.leaseMs > 0 ? body.leaseMs : DEFAULT_LEASE_MS;
  entry.card.claim = { by, at: new Date(now).toISOString(), expiresAt: new Date(now + leaseMs).toISOString() };
  return ok({ task: entry.card });
}

// Links are appended with no dedupe: the same address twice makes two links.
export function links({ book, ref, body }) {
  const entry = find(book, ref);
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  if (!entry || !/^https?:\/\//i.test(url)) return refuse(400, {});
  const link = { id: `l-${(entry.card.links?.length ?? 0) + 1}`, url };
  if (typeof body.label === 'string' && body.label.trim()) link.label = body.label.trim();
  if (typeof body.kind === 'string' && body.kind.trim()) link.kind = body.kind.trim();
  entry.card.links = [...(entry.card.links ?? []), link];
  return ok();
}
