---
"loopwright": minor
---

feat: The Claude review spends no Actions minutes until you turn it on.
pt: A review do Claude não gasta minutos do Actions até você ligar.
breaking: Claude no longer reviews PRs in CI by default. To keep it, run `gh variable set CLAUDE_REVIEW --body on`. An existing install keeps reviewing until you replace its files, as `docs/loopwright/loop-harness.md` says.
