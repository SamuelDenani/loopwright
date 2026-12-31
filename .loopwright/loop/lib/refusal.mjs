/** A refusal, with one line per problem and all of them at once, so that it is fixed in one go. */
export const refused = (problems) => ({
  code: 1,
  out: problems.map(({ rule, what }) => `REFUSED ${rule}: ${what}`).join('\n'),
});
