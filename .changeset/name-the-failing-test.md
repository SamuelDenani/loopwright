---
"loopwright": minor
---

fix: The gate names the failing test instead of blaming missing coverage.
pt: O portão diz qual teste falhou em vez de culpar a cobertura.
breaking: A failing test now blocks, and refuses a new baseline, whatever the policies in `metrics` say. Fix the test.
