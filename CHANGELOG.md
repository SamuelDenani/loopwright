# loopwright

## 0.6.0

### Minor Changes

- feat: Nothing is dispatched until the approval of the task is recorded.
  pt: Nada é despachado até que a aprovação da tarefa seja registrada.
  breaking: Replace the old skills and agents, [as listed here](https://github.com/SamuelDenani/loopwright/blob/main/docs/loopwright/onboarding.md#upgrading-from-v050): they cannot record an approval. The next `/execute-issue` on an RFC that is under way shows the title and criteria of its open tasks and asks once.
- feat: Keep RFCs and tasks on an Agentistics board, opt-in and experimental.
  pt: Mantenha RFCs e tarefas num quadro do Agentistics, opcional e experimental.

## 0.5.0

### Minor Changes

- feat: A fix starts from a cause that was found, not guessed.
  pt: A correção parte de uma causa encontrada, não de um palpite.
- feat: Independent tasks run side by side, and a ledger keeps the record.
  pt: Tarefas independentes rodam lado a lado, e um registro guarda o histórico.
  breaking: The old ledgers in ~/.claude/loop-ledgers are not read. Finish those tasks before you reinstall.
- feat: The loop lists the forbidden acts as your language spells them.
  pt: O loop lista os atos proibidos como a sua linguagem os escreve.
- feat: A repo with no package.json gets the loop, with no gate.
  pt: Um repositório sem package.json recebe o loop, sem gate.
- feat: /onboard maps your repo and writes a persona for each area.
  pt: O /onboard mapeia o repositório e escreve uma persona para cada área.
  breaking: Reinstall the agents and skills, then run /onboard before /grill-rfc or /execute-issue, [as listed here](https://github.com/SamuelDenani/loopwright/blob/main/docs/loopwright/onboarding.md#upgrading-from-v040).
- feat: Refresh or add an area, and audit what went stale.
  pt: Atualize ou adicione uma área, e audite o que ficou desatualizado.
- feat: Each area that a branch touches gets its own review.
  pt: Cada área que o branch toca recebe a própria revisão.

## 0.4.0

### Minor Changes

- feat: The gate measures tests and coverage on `bun test` projects.
  pt: O gate mede testes e cobertura em projetos com `bun test`.

### Patch Changes

- fix: The installer finds peer TypeScript and code under `packages/`.
  pt: O instalador acha TypeScript em peer dependencies e código em `packages/`.
- fix: A project function such as `fit()` no longer counts as a test.
  pt: Uma função do projeto como `fit()` não conta mais como teste.
  breaking: Integrity counts can drop: record the baseline again to stay strict.

## 0.3.0

### Minor Changes

- fix: New clones score their pushes once the engine is installed.
  pt: Clones novos pontuam o push depois de instalar o motor.
- fix: The gate names the failing test instead of blaming missing coverage.
  pt: O portão diz qual teste falhou em vez de culpar a cobertura.
  breaking: A failing test now blocks, and refuses a new baseline, whatever the policies in `metrics` say. Fix the test.
- fix: CI runs the gate on the Node version your project declares.
  pt: O CI roda o portão na versão do Node que o projeto pede.
  breaking: An existing install stays on Node 22 until you replace its workflow, [as listed here](https://github.com/SamuelDenani/loopwright/blob/v0.3.0/docs/loopwright/quality-gate.md#turning-it-on-in-a-repo-that-already-has-loopwright). After that, a range such as `>=20` takes the newest Node.
- feat: The Claude review spends no Actions minutes until you turn it on.
  pt: A review do Claude não gasta minutos do Actions até você ligar.
  breaking: Claude no longer reviews PRs in CI by default. To keep it, run `gh variable set CLAUDE_REVIEW --body on`. An existing install keeps reviewing until you replace its files, [listed here](https://github.com/SamuelDenani/loopwright/blob/v0.3.0/docs/loopwright/quality-gate.md#turning-it-on-in-a-repo-that-already-has-loopwright).

## 0.2.0

### Minor Changes

- feat: One-command install for JavaScript and TypeScript projects.
  pt: Instalação com um comando em projetos JavaScript e TypeScript.
- feat: Architecture diagram to approve before the work is split into tasks.
  pt: Diagrama da arquitetura para aprovar antes de dividir as tarefas.
- feat: Files can leave the size check and keep the integrity check.
  pt: Arquivo pode sair da conta de tamanho e seguir na de integridade.
- feat: The gate can score every push on your own machine.
  pt: O portão pode avaliar cada push na sua própria máquina.

### Patch Changes

- fix: Biome rules silenced in the code count too.
  pt: Regras do Biome silenciadas no código também contam.
- fix: A report cut off midway no longer passes as a success.
  pt: Relatório cortado no meio não passa mais como sucesso.
- fix: Type-only tests no longer count as tests without assertions.
  pt: Testes só de tipo não contam mais como testes sem verificação.
