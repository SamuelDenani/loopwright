// The routes of a card that carry a lease, its links and the sessions filed on it. `post` answers only when the board said ok.
const isText = (value) => typeof value === 'string' && value !== '';

export function leaseRoutes({ post, card, need }) {
  return {
    // The end of the lease, as the board wrote it.
    async claim(ref, by, leaseMs) {
      const { task } = await post(`${card(ref)}/claim`, { by, leaseMs });
      return need(isText(task?.claim?.expiresAt), task?.claim?.expiresAt);
    },
    release: async (ref, by) => void (await post(`${card(ref)}/claim`, { by, release: true })),
    addLink: async (ref, { url, label, kind }) => void (await post(`${card(ref)}/links`, { url, label, kind })),
    // `target` is { sessionId | conversationId, subtaskId }: only these fields are ever sent.
    file: async (ref, { sessionId, conversationId, subtaskId }) => void (await post(`${card(ref)}/sessions`, { sessionId, conversationId, subtaskId })),
  };
}
