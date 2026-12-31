#!/usr/bin/env bash
# Vendors loopwright into repos with no package.json (a go.mod, a pyproject.toml)
# and asserts that they get the loop and no gate. Run from the loopwright repo root:
#   bash .loopwright/tests/installer-no-gate.test.sh
set -euo pipefail
SOURCE=$(pwd)
# The same two things as in installer.test.sh, which no host gets: other worktrees, and the reports of a test run.
marker="$SOURCE/.claude/worktrees/installer-test"
reports="$SOURCE/.loopwright/loop/reports"
work=$(mktemp -d); trap 'rm -rf "$work" "$marker" "$reports"; rmdir "$SOURCE/.claude/worktrees" 2>/dev/null || true' EXIT
mkdir -p "$marker" "$reports" && echo x > "$marker/file" && echo x > "$reports/test-results.json"
fail() { echo "FAIL: $1"; exit 1; }
git_t() { git -c user.name=t -c user.email=t@example.com "$@"; }
install() { LOOPWRIGHT_SOURCE="$SOURCE" bash "$SOURCE/install.sh" 2>&1; }
# The installer's whole output, so that the last lines can be read.
fixture() { mkdir "$work/$1" && cd "$work/$1" && git init -q -b main . && echo "$3" > "$2"; }

# --- a repo with only a go.mod ------------------------------------------------
fixture go go.mod 'module example.com/app'
out=$(install) || { echo "$out"; fail "the installer stopped in a repo with no package.json"; }
node .loopwright/loop/cli.mjs commands | grep -q 'no gate' || fail "loop commands does not say that there is no gate"
node .loopwright/loop/cli.mjs shortcuts >/dev/null || fail "loop shortcuts does not run"
[ ! -e .loopwright/config.json ] || fail "a config.json was written"
[ ! -e .githooks ] || fail "git hooks were vendored"
[ -z "$(ls .github/workflows 2>/dev/null)" ] || fail "a workflow was vendored"
[ -f .github/ISSUE_TEMPLATE/task.yml ] || fail "the issue templates are missing"
[ -f .claude/agents/coder.md ] || fail "the agents are missing"
[ ! -e .claude/worktrees ] || fail ".claude/worktrees was copied into the host"
[ ! -e .loopwright/loop/reports ] || fail "loop/reports was copied into the host"
[ -f .claude/skills/onboard/SKILL.md ] && [ -f .claude/agents/area-mapper.md ] && [ -f .claude/agents/persona-writer.md ] || fail "/onboard and its two agents are missing"
[ -f docs/loopwright/principles.md ] || fail "the docs are missing"
[ -f setup.sh ] || fail "setup.sh is missing"
[ -f .loopwright/loop/cli.mjs ] && [ -f .loopwright/scripts/run-report.mjs ] || fail "the loop or the scripts it imports are missing"
[ ! -d .loopwright/tests ] || fail ".loopwright/tests was vendored"
[ "$(grep -c 'loopwright:start' CLAUDE.md)" = 1 ] || fail "the CLAUDE.md section is missing or doubled"
grep -q 'no gate' CLAUDE.md || fail "CLAUDE.md does not say that there is no gate"
! grep -q 'run-report.mjs' CLAUDE.md || fail "CLAUDE.md names the gate's commands"
echo "$out" | tail -n 4 | grep -q '/onboard' || fail "the last lines do not name /onboard"
echo "$out" | tail -n 4 | grep -q 'root of the repo' || fail "the last lines do not say where the package.json goes"

# A2: commit and push, with nothing in the way.
[ -z "$(git config core.hooksPath)" ] || fail "core.hooksPath is set"
git init -q --bare -b main "$work/go-remote.git"
git remote add origin "$work/go-remote.git"
git add -A
git_t commit -qm 'install loopwright'
git push -q origin main || fail "the push was refused"
git clone -q "$work/go-remote.git" "$work/go-clone"
mkdir "$work/go-clone/.githooks"   # a folder of its own by that name must not be wired either
(cd "$work/go-clone" && npm ci --prefix .loopwright >/dev/null)
[ -z "$(git -C "$work/go-clone" config --local core.hooksPath)" ] || fail "npm ci in a clone wired a hook"

# Reinstalling changes nothing.
install >/dev/null
[ "$(grep -c 'loopwright:start' CLAUDE.md)" = 1 ] || fail "the section was added twice"

# A4: a package.json appears, and the gate arrives with the usual section.
echo '{ "name": "late", "private": true }' > package.json
out=$(install)
[ -f .loopwright/config.json ] || fail "no config.json after a package.json appeared"
[ -f .github/workflows/quality-gate.yml ] && [ -d .githooks ] || fail "the gate did not arrive"
[ "$(git config core.hooksPath)" = .githooks ] || fail "the hooks were not wired"
[ "$(grep -c 'loopwright:start' CLAUDE.md)" = 1 ] || fail "the section was added, not swapped"
grep -q 'run-report.mjs' CLAUDE.md && ! grep -q 'no gate' CLAUDE.md || fail "the section is not the usual one"
echo "$out" | tail -n 4 | grep -q '/onboard' || fail "the last lines do not name /onboard (gate)"

# A repo that has a gate and loses its package.json keeps everything, and is told.
cp .loopwright/config.json "$work/config.before"
rm package.json
out=$(install)
cmp -s .loopwright/config.json "$work/config.before" || fail "the config changed"
[ -f .github/workflows/quality-gate.yml ] && [ -d .githooks ] || fail "the gate was lost"
grep -q 'run-report.mjs' CLAUDE.md || fail "the section lost the gate"
echo "$out" | grep -q 'package.json' || fail "nothing said that the package.json is gone"

# A CLAUDE.md with CRLF line endings: the old section goes, the person's lines stay byte for byte.
fixture crlf go.mod 'module example.com/app'
printf 'My notes\r\n\r\n<!-- loopwright:start -->\r\nOLD SECTION\r\n<!-- loopwright:end -->\r\nMore notes\r\n' > CLAUDE.md
install >/dev/null
! grep -q 'OLD SECTION' CLAUDE.md || fail "a CRLF CLAUDE.md kept the old section"
grep -q 'no gate' CLAUDE.md || fail "a CRLF CLAUDE.md did not get the section"
[ "$(head -n 2 CLAUDE.md | od -c)" = "$(printf 'My notes\r\n\r\n' | od -c)" ] || fail "the person's first lines changed"
[ "$(tail -n 1 CLAUDE.md)" = "$(printf 'More notes\r')" ] || fail "the person's last line changed"
echo '{ "name": "late", "private": true }' > package.json
install >/dev/null
! grep -q 'no gate' CLAUDE.md && grep -q 'run-report.mjs' CLAUDE.md || fail "a CRLF CLAUDE.md kept the section that says there is no gate"
[ "$(tail -n 1 CLAUDE.md)" = "$(printf 'More notes\r')" ] || fail "the person's last line changed after the swap"

# --- a repo with only a pyproject.toml ----------------------------------------
fixture py pyproject.toml '[project]'
install >/dev/null || fail "the installer stopped in a pyproject.toml repo"
[ ! -e .loopwright/config.json ] && [ -z "$(git config core.hooksPath)" ] || fail "the pyproject.toml repo got a gate"
node .loopwright/loop/cli.mjs commands | grep -q 'no gate' || fail "loop commands does not say that there is no gate (pyproject)"
echo "installer no-gate test: PASS"
