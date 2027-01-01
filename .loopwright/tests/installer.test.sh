#!/usr/bin/env bash
# Smoke test: vendor loopwright into a create-next-app-like fixture repo and
# assert the gate produces a verdict. Run from the loopwright repo root:
#   bash .loopwright/tests/installer.test.sh
set -euo pipefail
SOURCE=$(pwd)
# A working clone keeps other worktrees under .claude/worktrees, and the installer must not copy them.
marker="$SOURCE/.claude/worktrees/installer-test"
# A test run writes reports under loop/, which no host gets either.
reports="$SOURCE/.loopwright/loop/reports"
work=$(mktemp -d); trap 'rm -rf "$work" "$marker" "$reports"; rmdir "$SOURCE/.claude/worktrees" 2>/dev/null || true' EXIT
mkdir -p "$marker" "$reports" && echo x > "$marker/file" && echo x > "$reports/test-results.json"
cd "$work"
git init -q .
git remote add origin git@github.com:owner/repo.git
mkdir -p app
cat > package.json <<'JSON'
{ "name": "fixture-next-app", "private": true,
  "dependencies": { "next": "15.0.0" },
  "devDependencies": { "typescript": "^5.7.2", "eslint": "^9.17.0" } }
JSON
echo '{"compilerOptions":{"strict":true}}' > tsconfig.json
echo '{}' > package-lock.json
echo 'export const answer: number = 42;' > app/answer.ts

# Pre-existing .gitignore with NO trailing newline — install.sh must not
# concatenate its appended lines onto the last existing line.
printf 'node_modules/' > .gitignore

LOOPWRIGHT_SOURCE="$SOURCE" bash "$SOURCE/install.sh" | tee install.out
tail -n 4 install.out | grep -q '/onboard' || { echo "FAIL: the last lines do not name /onboard"; exit 1; }
rm install.out
[ -f .loopwright/claude-md-section.no-gate.md ] || { echo "FAIL: the no-gate section file was not vendored"; exit 1; }
[ ! -e .loopwright/loop/reports ] || { echo "FAIL: loop/reports was copied into the host"; exit 1; }
[ ! -e .claude/worktrees ] || { echo "FAIL: .claude/worktrees was copied into the host"; exit 1; }
for f in .claude/skills/onboard/SKILL.md .claude/agents/area-mapper.md .claude/agents/persona-writer.md; do
  [ -f "$f" ] || { echo "FAIL: $f was not vendored"; exit 1; }
done

[ -f .loopwright/config.json ] || { echo "FAIL: no config.json generated"; exit 1; }
grep -q '"adapter": "unconfigured"' .loopwright/config.json || { echo "FAIL: tests should be unconfigured"; exit 1; }
grep -q 'loopwright:start' CLAUDE.md || { echo "FAIL: CLAUDE.md section missing"; exit 1; }

# Regression: .loopwright/tests must never be vendored into a host repo — a
# host running its own lint over the tree would otherwise trip over the
# engine's fixtures. And the eslint adapter must never traverse .loopwright/
# when it lints the host.
[ ! -d .loopwright/tests ] || { echo "FAIL: .loopwright/tests was vendored into the host"; exit 1; }
grep -q -- "--ignore-pattern '.loopwright/\*\*'" .loopwright/scripts/adapters/eslint.mjs || { echo "FAIL: eslint adapter default command missing --ignore-pattern '.loopwright/**'"; exit 1; }
node .loopwright/loop/cli.mjs commands | grep -q '^- lint: eslint' || { echo "FAIL: the loop CLI does not run in the host"; exit 1; }
# The release workflow tags and publishes. A host that never opted in must not
# receive it (P8), nor this repo's own release notes.
[ ! -e .github/workflows/release.yml ] || { echo "FAIL: the release workflow was vendored into the host"; exit 1; }
[ ! -e .changeset ] || { echo "FAIL: .changeset was vendored into the host"; exit 1; }
[ -f .github/workflows/quality-gate.yml ] || { echo "FAIL: the gate workflow is missing"; exit 1; }
[ "$(grep -cx '\.loopwright/reports/' .gitignore)" = "1" ] || { echo "FAIL: gitignore reports line missing/duplicated"; exit 1; }
[ "$(grep -cx '\.loopwright/node_modules/' .gitignore)" = "1" ] || { echo "FAIL: gitignore node_modules line missing/duplicated"; exit 1; }
[ "$(grep -c 'node_modules/.loopwright' .gitignore)" = "0" ] || { echo "FAIL: gitignore lines concatenated (no trailing newline bug)"; exit 1; }

node .loopwright/scripts/run-report.mjs --all
node .loopwright/scripts/quality-gate.mjs || true   # verdict may be block; we assert it RAN
[ -f .loopwright/reports/quality-gate.json ] || { echo "FAIL: gate produced no verdict"; exit 1; }

# A clone gets the hooks from installing the engine, and from nothing else.
[ "$(git config core.hooksPath)" = .githooks ] || { echo "FAIL: install.sh left the hooks off"; exit 1; }
git add -A
git -c user.name=t -c user.email=t@example.com commit -qm 'install loopwright' --no-verify
git clone -q . clone
[ -z "$(git -C clone config --local core.hooksPath)" ] || { echo "FAIL: the clone came with hooks on, so this proves nothing"; exit 1; }
(cd clone && npm ci --prefix .loopwright)
[ "$(git -C clone config core.hooksPath)" = .githooks ] || { echo "FAIL: npm ci in a clone left the hooks off"; exit 1; }
rm -rf clone

# The tracker CLI is vendored and runs with nothing set. A throwaway HOME keeps a real
# ~/.loopwright/config.yml from deciding the answer.
fake_home=$(mktemp -d)
[ "$(HOME="$fake_home" node .loopwright/tracker/cli.mjs which | head -1)" = "tracker: github (base default)" ] || { echo "FAIL: tracker which did not print the base default"; exit 1; }

# Onboarding, with CLI calls only, then a reinstall over it: what it wrote stays, so `status` still exits 0
# and CLAUDE.md still lists the areas, outside the markers that the installer owns.
loop() { node .loopwright/loop/cli.mjs "$@"; }
loop onboard start >/dev/null
printf '%s' '{"areas":[{"id":"app","paths":["app/**"]}],"rest":true}' | loop onboard answer areas --input - >/dev/null
printf '%s' '"An app."' | loop onboard answer product --input - >/dev/null
for key in never offLimits replacing; do printf '[]' | loop onboard answer "$key" --input - >/dev/null; done
printf '%s' '{"coordinator":"Nora","areas":{"app":{"builder":"Vera","reviewer":"Otto"},"rest":{"builder":"Ines","reviewer":"Luca"}}}' | loop onboard answer names --input - >/dev/null
for area in app rest; do printf '{"area":"%s","does":"It is %s.","test":null}' "$area" "$area" | loop onboard map --input - >/dev/null; done
for who in app:Vera:builder app:Otto:reviewer rest:Ines:builder rest:Luca:reviewer; do
  IFS=: read -r area name role <<<"$who"
  direct=''; [ "$role" = builder ] && direct=$'\n<!-- direct session -->\nPair with the person.'
  printf '{"area":"%s","role":"%s","body":%s}' "$area" "$role" "$(node -e 'process.stdout.write(JSON.stringify(process.argv[1]))' "You are $name. It starts in app/answer.ts:1.$direct")" | loop onboard personas --input - >/dev/null
done
loop onboard check >/dev/null
loop onboard status >/dev/null || { echo "FAIL: onboarding is not complete before the reinstall"; exit 1; }
grep -q 'loopwright:areas:start' CLAUDE.md || { echo "FAIL: CLAUDE.md has no list of areas"; exit 1; }
cp CLAUDE.md before.md
LOOPWRIGHT_SOURCE="$SOURCE" bash "$SOURCE/install.sh" >/dev/null
loop onboard status >/dev/null || { echo "FAIL: status does not exit 0 after the reinstall"; exit 1; }
areas() { sed -n '/loopwright:areas:start/,/loopwright:areas:end/p' "$1"; }
[ -n "$(areas CLAUDE.md)" ] && [ "$(areas CLAUDE.md)" = "$(areas before.md)" ] || { echo "FAIL: the reinstall changed the list of areas in CLAUDE.md"; exit 1; }
grep -q 'Builder: Vera' CLAUDE.md || { echo "FAIL: CLAUDE.md lost the builder of app"; exit 1; }
rm before.md

# Idempotency: second run must not duplicate the CLAUDE.md section or gitignore
# lines, and what a new version no longer ships must go.
touch .loopwright/loop/commands/gone.mjs .loopwright/scripts/gone.mjs .loopwright/tracker/gone.mjs
LOOPWRIGHT_SOURCE="$SOURCE" bash "$SOURCE/install.sh"
[ "$(grep -c 'loopwright:start' CLAUDE.md)" = "1" ] || { echo "FAIL: CLAUDE.md section duplicated"; exit 1; }
[ "$(grep -cx '\.loopwright/reports/' .gitignore)" = "1" ] || { echo "FAIL: gitignore duplicated"; exit 1; }
[ -z "$(find .loopwright/loop .loopwright/scripts .loopwright/tracker -name gone.mjs)" ] || { echo "FAIL: a file deleted upstream survived a reinstall"; exit 1; }
[ -f .loopwright/loop/cli.mjs ] || { echo "FAIL: the reinstall lost the loop CLI"; exit 1; }
HOME="$fake_home" node .loopwright/tracker/cli.mjs which >/dev/null || { echo "FAIL: tracker which broke after the second install"; exit 1; }
rm -rf "$fake_home"
echo "installer smoke test: PASS"
