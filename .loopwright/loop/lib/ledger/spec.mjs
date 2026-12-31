/** The spec of a task: the one file of the loop's own that a task commits, so it asks for no review of an area and is never outside its paths. */

/** `docs/specs/issue-<id>.md`. The agents and skills name the same path, with `<N>` for the number. */
export const specOf = (id) => `docs/specs/issue-${id}.md`;

/** Whether `file` is the spec of task `id`: another task's spec is a file like any other. */
export const isSpecOf = (id, file) => file === specOf(id);
