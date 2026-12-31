#!/usr/bin/env bash
# Vendors the loopwright layer into the current repo. Idempotent:
# re-running updates the engine and never overwrites your config, baseline,
# or any integration file you already have. Docs: docs/loopwright/ after install.
set -euo pipefail

[ -d .git ] || { echo "install.sh: run this from the root of a git repo."; exit 1; }

# --- fetch source ------------------------------------------------------------
# The latest release by default. LOOPWRIGHT_VERSION pins another one, or takes
# `main` for unreleased code. The installer that runs is the one that version
# shipped, so an old version never meets a newer installer's file list.
if [ -z "${LOOPWRIGHT_SOURCE:-}" ]; then
  repo=SamuelDenani/loopwright
  ref="${LOOPWRIGHT_VERSION:-latest}"
  if [ "$ref" = latest ]; then
    # GitHub redirects this to the release's tag, or to the empty list.
    url=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$repo/releases/latest") \
      || { echo "install.sh: could not ask GitHub for the latest release."; exit 1; }
    case "$url" in
      */releases/tag/*) ref="${url##*/}" ;;
      */releases) ref=main; echo "source:      no release yet, using main" ;;
      *) echo "install.sh: could not read the latest release from $url"; exit 1 ;;
    esac
  fi
  if [ "$ref" != main ]; then
    ref="v${ref#v}"
    [[ "$ref" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] \
      || { echo "install.sh: LOOPWRIGHT_VERSION takes a version such as 0.2.0, or main."; exit 1; }
  fi
  path="refs/tags/$ref"
  [ "$ref" != main ] || path=refs/heads/main

  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "https://codeload.github.com/$repo/tar.gz/$path" | tar -xz -C "$tmp" --strip-components=1 \
    || { echo "install.sh: could not download loopwright $ref."; exit 1; }
  LOOPWRIGHT_SOURCE="$tmp" LOOPWRIGHT_REF="$ref" bash "$tmp/install.sh" </dev/null
  exit
fi
src="$LOOPWRIGHT_SOURCE"
echo "source:      ${LOOPWRIGHT_REF:-$src (local override)}"

# --- gate or no gate ---------------------------------------------------------
# A repo with a package.json gets the gate. One without gets the loop alone:
# nothing in it can measure, so it has no verdict. A config.json that is
# already there keeps its gate, whatever became of the package.json.
gate=yes
if [ ! -f package.json ] && [ ! -f .loopwright/config.json ]; then
  gate=no
  echo "no gate:     no package.json, so this repo gets the loop and no verdict"
elif [ ! -f package.json ]; then
  echo "package.json: none, but the gate in .loopwright/config.json is kept as it is"
fi

# --- engine: always synced ---------------------------------------------------
# .loopwright/tests is deliberately NOT vendored: hosts don't run engine
# tests (the CI steps that do are repo-guarded to SamuelDenani/loopwright),
# and shipping them here would put fixture files under the host's own lint
# root.
mkdir -p .loopwright
for dir in scripts loop tracker; do
  rm -rf ".loopwright/$dir"
  cp -R "$src/.loopwright/$dir" .loopwright/
done
# What a test run left in a working clone is not part of the loop.
rm -rf .loopwright/loop/reports
for f in package.json package-lock.json config.default.json vitest.config.mjs claude-md-section.md claude-md-section.no-gate.md; do
  cp "$src/.loopwright/$f" ".loopwright/$f"
done
echo "engine:      synced .loopwright/scripts, .loopwright/tracker and .loopwright/loop (never edits config.json/baseline.json)"

# --- integration files: copy only when absent --------------------------------
# release.yml publishes loopwright itself. A host gets no workflow that tags
# or publishes unless it opts in (P8).
copied=0 skipped=0
while IFS= read -r rel; do
  if [ -e "$rel" ]; then skipped=$((skipped+1)); else
    mkdir -p "$(dirname "$rel")"
    cp "$src/$rel" "$rel"
    copied=$((copied+1))
  fi
done < <(cd "$src" && if [ "$gate" = yes ]; then
  find .claude/agents .claude/skills .github .githooks docs/loopwright setup.sh -type f ! -path .github/workflows/release.yml
else
  find .claude/agents .claude/skills .github docs/loopwright setup.sh -type f ! -path '.github/workflows/*'
fi)
echo "integration: $copied file(s) copied, $skipped left untouched"

# --- host touches ------------------------------------------------------------
touch .gitignore
if [ -s .gitignore ] && [ "$(tail -c1 .gitignore)" != "" ]; then
  echo >> .gitignore
fi
grep -qx '\.loopwright/reports/' .gitignore || echo '.loopwright/reports/' >> .gitignore
grep -qx '\.loopwright/node_modules/' .gitignore || echo '.loopwright/node_modules/' >> .gitignore
start='<!-- loopwright:start -->'; end='<!-- loopwright:end -->'
touch CLAUDE.md
section=.loopwright/claude-md-section.md
[ "$gate" = yes ] || section=.loopwright/claude-md-section.no-gate.md
if grep -qF "$start" CLAUDE.md; then
  grep -qF "$end" CLAUDE.md || { echo "install.sh: CLAUDE.md has a loopwright:start marker but no end marker — fix the file manually"; exit 1; }
  # A marker line may end in \r (CRLF). It is printed as it was, and the section takes its ending.
  awk -v s="$start" -v e="$end" -v f="$section" '
    { l = $0; cr = ""; if (sub(/\r$/, "", l)) cr = "\r" }
    l==s {print; while ((getline line < f) > 0) print line cr; skip=1; next}
    l==e {print; skip=0; next}
    !skip {print}' CLAUDE.md > CLAUDE.md.tmp && mv CLAUDE.md.tmp CLAUDE.md
else
  { echo ""; echo "$start"; cat "$section"; echo "$end"; } >> CLAUDE.md
fi
echo "host:        .gitignore + CLAUDE.md section updated"

# --- config + deps -----------------------------------------------------------
if [ "$gate" = no ]; then
  (cd .loopwright && npm ci)
  echo
  echo "Done. This repo has no gate and no verdict, so every PR stays a draft until one exists."
  echo "Next: run ./setup.sh (needs gh auth) to create the labels, then run /onboard in"
  echo "Claude Code before the first /grill-rfc or /execute-issue. A package.json at the"
  echo "root of the repo and another run of this installer bring the gate."
  exit 0
fi
if [ -f .loopwright/config.json ]; then
  echo "config:      .loopwright/config.json exists — left as is"
else
  node .loopwright/scripts/detect-stack.mjs
fi
(cd .loopwright && npm ci)
node .loopwright/scripts/wire-hooks.mjs   # again, for an npm that ignores scripts
echo
echo "Done. Next: review .loopwright/config.json, then run ./setup.sh (needs gh auth)"
echo "to configure labels, branch protection and record the initial baseline."
echo "Then run /onboard in Claude Code, before the first /grill-rfc or /execute-issue."
