#!/usr/bin/env bash
# One-time (idempotent) setup for a repo using the loopwright layer.
# Everything file-based ships with the template; this script configures the
# GitHub state that cannot live in files, then records the initial quality
# baseline. Safe to re-run, and safe to run on an existing repo you are
# retrofitting.
set -euo pipefail

gh auth status >/dev/null || { echo "gh is not authenticated. Run: gh auth login"; exit 1; }
REPO=$(node --input-type=module -e "
import { spawnSync } from 'node:child_process';
import { repoOf } from './.loopwright/scripts/lib/repo.mjs';
const exec = (file, args) => spawnSync(file, args, { encoding: 'utf8' });
process.stdout.write(repoOf(exec, 'origin') ?? '');
" 2>/dev/null || true)
if [ -z "$REPO" ]; then
  echo "This clone has no usable 'origin' remote, so there is no repository to set up."
  echo "Add one: git remote add origin git@github.com:<owner>/<repo>.git"
  exit 1
fi
echo "Setting up ${REPO}"

# --- labels ------------------------------------------------------------------
ensure_label() {
  local name=$1 color=$2 desc=$3
  if gh label list --repo "$REPO" --json name -q '.[].name' | grep -qx "$name"; then
    gh label edit "$name" --repo "$REPO" --color "$color" --description "$desc" >/dev/null
    echo "label ok:       $name"
  else
    gh label create "$name" --repo "$REPO" --color "$color" --description "$desc" >/dev/null
    echo "label created:  $name"
  fi
}
ensure_label rfc  0e8a16 "RFC: top-level design and intent"
ensure_label task 1d76db "Task: implementable unit linked to an RFC"

# --- no gate -----------------------------------------------------------------
# No config.json: the installer found no package.json, so there is no verdict to
# require, no hook to wire and no baseline to record.
if [ ! -f .loopwright/config.json ]; then
  echo "no gate:        this repo has no .loopwright/config.json, so there is no verdict."
  echo "                Branch protection is not asked for: no check would ever publish."
  echo "                Every PR stays a draft. Add a package.json at the root of the repo, run install.sh again,"
  echo "                then run this script again to protect the branch."
  echo "Done."
  exit 0
fi
ensure_label run-gate fbca04 "Ask CI for a Quality gate verdict on this PR"

# --- Claude review in CI -----------------------------------------------------
review_workflow=.github/workflows/claude-code-review.yml
review=$(gh variable list --repo "$REPO" --json name,value -q '.[] | select(.name == "CLAUDE_REVIEW") | .value') || review=unknown
# A workflow from before the switch existed reviews whatever the variable says.
if [ -f "$review_workflow" ] && ! grep -q 'vars.CLAUDE_REVIEW' "$review_workflow"; then review=on; fi
case "$review" in
  [oO][nN])
    echo "review on:      Claude reviews every push to a PR that is not a draft"
    if ! gh secret list --repo "$REPO" --json name -q '.[].name' | grep -qx CLAUDE_CODE_OAUTH_TOKEN; then
      echo "secret MISSING: CLAUDE_CODE_OAUTH_TOKEN — the Claude review is on and needs it."
      echo "                Set it with: gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo ${REPO}"
    fi ;;
  unknown)
    echo "review unknown: could not read the CLAUDE_REVIEW variable (reason above)" ;;
  *)
    echo "review off:     Claude does not review PRs in CI. To turn it on:"
    echo "                gh variable set CLAUDE_REVIEW --repo ${REPO} --body on"
    echo "                gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo ${REPO}" ;;
esac

# --- branch protection -------------------------------------------------------
# A verdict must be green before anything merges into the default branch: the
# CI one, unless `verdict.ci` says the default branch does without it.
BRANCH=$(gh repo view "$REPO" --json defaultBranchRef -q .defaultBranchRef.name)
CI_POLICY=$(node -p "JSON.parse(require('fs').readFileSync('.loopwright/config.json', 'utf8')).verdict?.ci ?? ''" 2>/dev/null || true)
CHECK="Quality gate"
[ "$CI_POLICY" != "on-request" ] || CHECK="Quality gate (local)"
if gh api -X PUT "repos/${REPO}/branches/${BRANCH}/protection" \
  --input - >/dev/null <<JSON
{
  "required_status_checks": { "strict": false, "contexts": ["${CHECK}"] },
  "enforce_admins": false,
  "required_pull_request_reviews": null,
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
then
  echo "protection ok:  ${BRANCH} requires \"${CHECK}\""
else
  # GitHub Free has no branch protection on private repos. The rest of the
  # setup is still worth having, and the gap has to be said out loud.
  echo "protection MISSING: GitHub refused to protect ${BRANCH} (reason above)."
  echo "                Nothing on GitHub stops a red PR from being merged. Check"
  echo "                the verdict before you merge; /babysit-pr does."
fi

# --- git hooks ---------------------------------------------------------------
# Hooks the project already has are kept, and the script says how to chain ours.
node .loopwright/scripts/wire-hooks.mjs
[ "$(git config core.hooksPath)" != .githooks ] || echo "hooks ok:       core.hooksPath -> .githooks (pre-commit checks, pre-push gate)"

# --- initial baseline --------------------------------------------------------
if [ -f .loopwright/baseline.json ]; then
  echo "baseline ok:    .loopwright/baseline.json exists"
else
  node .loopwright/scripts/run-report.mjs --all
  node .loopwright/scripts/quality-gate.mjs --update-baseline
  echo "baseline created — review and commit it:"
  echo "  ALLOW_BASELINE=1 git commit .loopwright/baseline.json -m 'chore: record initial quality baseline'"
fi

echo "Done."
