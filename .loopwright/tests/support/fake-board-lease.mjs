// The lease of a card, and its links. The lease runs on the fake's own clock.
import { find, ok, refuse, reservedName, reservedRefusal } from './fake-board-shared.mjs';

const DEFAULT_LEASE_MS = 30 * 60 * 1000;

export function claim({ book, ref, body }) {
  const entry = find(book, ref);
  if (!entry) return refuse(404, { reason: 'no_such_task' });
  const by = typeof body.by === 'string' ? body.by.trim() : '';
  if (reservedName(by)) return reservedRefusal(by);
  if (!by) return refuse(409, { reason: 'no_actor' });
  const held = entry.card.claim;
  const now = book.now();
  const taken = held && held.by !== by && Date.parse(held.expiresAt) > now;
  if (body.release === true) {
    if (held && held.by !== by) return refuse(409, { reason: 'other', heldBy: held.by });
    delete entry.card.claim;
    return ok();
  }
  if (taken) return refuse(409, { reason: 'held', heldBy: held.by, until: held.expiresAt });
  const leaseMs = typeof body.leaseMs === 'number' && body.leaseMs > 0 ? body.leaseMs : DEFAULT_LEASE_MS;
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
