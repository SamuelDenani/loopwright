# Release notes

A PR that changes something for whoever uses loopwright carries a note here,
in `.changeset/<any-name>.md`:

```markdown
---
"loopwright": minor
---

feat: Architecture diagram to approve before the work is split into tasks.
pt: Diagrama da arquitetura para aprovar antes de dividir as tarefas.
```

- The sentence starts with `feat:` or `fix:` and has at most 12 words. It says
  what the user gained, or what stopped breaking.
- Tests, CI, docs and refactors get no note. Neither does anything not yet
  proven to work.
- One note per novelty. When several PRs build one, the last carries the note.
- A translation line, such as `pt:`, is optional.
- A change that breaks a host, or that can move its verdict, gets a
  `breaking:` line saying what to do. While loopwright is `0.x` it is a
  `minor`: `major` would jump to `1.0.0`.

A test checks the format of every note, so a bad one fails the PR.

## Cutting a release

```bash
npm run release:prepare   # needs Node 22.11 or newer
```

It turns the pending notes into a `CHANGELOG.md` section and bumps the version.
Open that as a PR named `Release v<version>`. **A person merges it, because
merging it publishes**: `.github/workflows/release.yml` tags the merge commit
and creates the GitHub release from that section. Nothing else publishes: not a
version in `package.json` with no section, and not a later edit to a section.
If the workflow fails, re-run it.
