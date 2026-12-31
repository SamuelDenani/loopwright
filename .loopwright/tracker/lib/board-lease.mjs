// The routes of a card that carry a lease, its links and the sessions filed on it. `post` answers only when the board said ok.

export function leaseRoutes({ post, card, need, isText }) {
  return {
    // The end of the lease, as the board wrote it.
    async claim(ref, by, leaseMs) {
      const { task } = await post(`${card(ref)}/claim`, { by, leaseMs });
      return need(isText(task?.claim?.expiresAt), task?.claim?.expiresAt);
    },
    release: async (ref, by) => void (await post(`${card(ref)}/claim`, { by, release: true })),
    addLink: async (ref, { url, label, kind }) => void (await post(`${card(ref)}/links`, { url, label, kind })),
    // `target` is { sessionId | conversationId, subtaskId }: only these fields are ever sent.
    // Answers where the session was filed before, when this took it from there.
    async file(ref, { sessionId, conversationId, subtaskId }) {
      return (await post(`${card(ref)}/sessions`, { sessionId, conversationId, subtaskId })).movedFrom;
    },
  };
}
