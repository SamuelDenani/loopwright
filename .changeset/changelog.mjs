// How `changeset version` writes CHANGELOG.md. Throwing here stops it before it
// changes any file, so a malformed note never reaches a release.
import { formatNote } from './note.mjs';

export default {
  async getReleaseLine({ id, summary }) {
    try {
      return formatNote(summary);
    } catch (error) {
      throw new Error(`.changeset/${id}.md: ${error.message}`, { cause: error });
    }
  },
  async getDependencyReleaseLine() {
    return '';
  },
};
