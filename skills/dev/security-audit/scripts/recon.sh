#!/usr/bin/env bash
# Read-only reconnaissance for a security audit.
#
# Usage: recon.sh [REPO_DIR] [OUT_DIR]
#   REPO_DIR  repository to inventory (default: current directory)
#   OUT_DIR   where to write the results (default: a new temporary directory)
#
# Inventories languages, manifests, lockfiles, CI workflows, security docs and hotspot
# patterns, and runs the advisory scanners that are already installed. It never builds,
# installs or runs the project's own code: no package scripts, no build.rs, no git hooks.
# Scanners that need the network (npm audit, osv-scanner, cargo audit's database fetch)
# only send dependency names and versions.

set -u

repo=$(cd "${1:-.}" && pwd) || { echo "no such directory: ${1:-.}" >&2; exit 1; }
out=${2:-$(mktemp -d "${TMPDIR:-/tmp}/recon.XXXXXX")}
mkdir -p "$out"
cd "$repo" || exit 1

# Never let the audited repository's git config run anything.
git_safe() {
  GIT_TERMINAL_PROMPT=0 GIT_NO_LAZY_FETCH=1 git --no-pager --no-optional-locks \
    -c core.fsmonitor=false -c core.hooksPath=/dev/null -c protocol.allow=never \
    -c diff.external= -c core.pager=cat "$@"
}

if git_safe rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git_safe ls-files -z | tr '\0' '\n' >"$out/files.txt"
  in_git=1
else
  find . -type f -not -path '*/.git/*' -not -path '*/node_modules/*' -not -path '*/target/*' \
    | sed 's|^\./||' >"$out/files.txt"
  in_git=0
fi

section() { printf '\n## %s\n\n' "$1"; }
have() { command -v "$1" >/dev/null 2>&1; }
# scan NAME PROBE CMD...: runs CMD with a time limit if the PROBE binary is installed,
# saving its output; notes what was skipped. PROBE is the binary that must exist (for cargo
# subcommands the plugin binary, such as cargo-audit, not cargo itself).
scan() {
  local name=$1 probe=$2
  shift 2
  if have "$probe"; then
    echo "- $name: running ($*)"
    if have timeout; then
      timeout 600 "$@" >"$out/scan-$name.txt" 2>&1
    else
      "$@" >"$out/scan-$name.txt" 2>&1
    fi
    echo "  exit $?, output in scan-$name.txt"
  else
    echo "- $name: not installed"
  fi
}
match() { grep -E "$1" "$out/files.txt"; }

{
  echo "# Recon: $repo"
  echo
  echo "Files: $(wc -l <"$out/files.txt" | tr -d ' ') (from $([ "$in_git" = 1 ] && echo 'git ls-files' || echo 'find'))"
  if [ "$in_git" = 1 ]; then
    echo "Commit: $(git_safe rev-parse --short HEAD 2>/dev/null) on $(git_safe rev-parse --abbrev-ref HEAD 2>/dev/null)"
  fi

  section "Languages (files per extension, top 15)"
  sed -n 's/.*\.\([A-Za-z0-9]\{1,8\}\)$/\1/p' "$out/files.txt" | sort | uniq -c | sort -rn | head -15

  section "Manifests and lockfiles"
  match '(^|/)(package\.json|pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|Cargo\.toml|Cargo\.lock|go\.mod|go\.sum|pyproject\.toml|requirements[^/]*\.txt|poetry\.lock|uv\.lock|Pipfile(\.lock)?|Gemfile(\.lock)?|composer\.(json|lock)|pom\.xml|build\.gradle(\.kts)?|.*\.csproj|Package\.swift|Podfile(\.lock)?|pubspec\.(yaml|lock)|mix\.exs|deno\.jsonc?)$' | grep -v '/node_modules/' | head -80

  section "Security documentation and policies"
  match '(^|/)(SECURITY\.md|THREAT[^/]*|security/[^/]*\.md|.*threat[-_]model[^/]*|deny\.toml|\.cargo/audit\.toml|CODEOWNERS|\.github/dependabot\.ya?ml|renovate\.json5?)$' | head -40

  section "CI/CD and containers"
  match '(^\.github/workflows/|^\.gitlab-ci\.yml$|^\.circleci/|^azure-pipelines\.yml$|^Jenkinsfile$|(^|/)Dockerfile[^/]*$|(^|/)docker-compose[^/]*\.ya?ml$|^\.buildkite/)' | head -60
  if ls .github/workflows/*.y*ml >/dev/null 2>&1; then
    echo
    echo "Workflow triggers and risky patterns:"
    grep -nE 'pull_request_target|workflow_run|issue_comment|permissions:|\$\{\{ *github\.event\.(pull_request|issue|comment|head_commit|review)|\$\{\{ *github\.head_ref|self-hosted|secrets\.' .github/workflows/*.y*ml | head -80
    echo
    echo "Actions not pinned to a commit SHA:"
    grep -nE 'uses: *[^ ./][^@ ]*@' .github/workflows/*.y*ml | grep -vE '@[0-9a-f]{40}' | head -40
  fi

  section "App frameworks and trust boundaries"
  match '(tauri\.conf\.json5?|capabilities/[^/]*\.json|electron[^/]*\.(js|ts|cjs|mjs)|preload\.(js|ts)|AndroidManifest\.xml|Info\.plist|\.entitlements|manifest\.json)$' | grep -v node_modules | head -40

  section "Hotspots (pattern: count, first matches)"
  hot() {
    local label=$1 pattern=$2 hits
    if [ "$in_git" = 1 ]; then
      hits=$(git_safe grep -nIE "$pattern" -- . ':!*.lock' ':!*lock.json' ':!*lock.yaml' ':!*.min.js' ':!*.svg' 2>/dev/null)
    else
      hits=$(grep -rnIE "$pattern" . --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=target 2>/dev/null)
    fi
    local n
    n=$(printf '%s' "$hits" | grep -c . || true)
    echo "### $label ($n)"
    printf '%s\n' "$hits" | head -8 | cut -c1-200
    echo
  }
  hot "process spawn / shell" '(Command::new|child_process|execSync|spawn\(|subprocess\.|os\.system|popen|ShellExecute|Runtime\.getRuntime\(\)\.exec|exec\.Command)'
  hot "dynamic code / HTML sinks" '(\beval\(|new Function\(|innerHTML|outerHTML|dangerouslySetInnerHTML|v-html|document\.write|insertAdjacentHTML)'
  hot "deserialisation" '(pickle\.loads?|yaml\.load\(|Marshal\.load|unserialize\(|ObjectInputStream|BinaryFormatter|serde_json::from_(slice|str|reader))'
  hot "SQL built from strings" '((SELECT|INSERT|UPDATE|DELETE)[^;]*("|'"'"')\s*(\+|\|\||%|\$\{|\.format)|format!\("[^"]*(SELECT|INSERT|UPDATE|DELETE))'
  hot "unsafe / FFI" '(\bunsafe\s*\{|unsafe fn|from_raw_parts|transmute|extern "C")'
  hot "crypto primitives" '(\bMD5\b|\bSHA1\b|md5\(|sha1\(|AES.?ECB|Math\.random|rand::random|thread_rng|ChaCha|Aes(128|256)Gcm|XChaCha|argon2|pbkdf2|scrypt|bcrypt)'
  hot "TLS verification off" '(danger_accept_invalid|accept_invalid_certs|InsecureSkipVerify|verify\s*=\s*False|rejectUnauthorized:\s*false|NODE_TLS_REJECT_UNAUTHORIZED|ServerCertificateValidationCallback|dangerous\(\))'
  hot "fail-open error handling" '(unwrap_or_default\(\)|\.ok\(\)\.flatten\(\)|except\s*:\s*pass|catch\s*\(\w*\)\s*\{\s*\}|catch\s*\{\s*\})'
  hot "paths and symlinks" '(canonicalize|realpath|symlink|O_NOFOLLOW|O_EXCL|create_new|lstat|Lstat)'
  hot "secrets in code" '(-----BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|xox[baprs]-|sk-[A-Za-z0-9]{20,}|password\s*=\s*"[^"]+")'
  hot "IPC / command handlers" '(#\[tauri::command\]|ipcMain\.(handle|on)|contextBridge|@app\.(route|get|post)|router\.(get|post|put|delete)|app\.(get|post|put|delete)\()'

  section "Scanners"
  if [ -f Cargo.lock ]; then
    scan cargo-audit cargo-audit cargo audit
    if [ -f deny.toml ]; then scan cargo-deny cargo-deny cargo deny --locked check advisories bans sources; fi
  fi
  if [ -f pnpm-lock.yaml ]; then scan pnpm-audit pnpm pnpm audit --prod;
  elif [ -f package-lock.json ]; then scan npm-audit npm npm audit --omit=dev;
  elif [ -f yarn.lock ]; then scan yarn-audit yarn yarn audit; fi
  if [ -f go.sum ]; then scan govulncheck govulncheck govulncheck ./...; fi
  if ls requirements*.txt >/dev/null 2>&1; then scan pip-audit pip-audit pip-audit -r "$(ls requirements*.txt | head -1)"; fi
  scan osv-scanner osv-scanner osv-scanner scan source -r .
  scan gitleaks gitleaks gitleaks detect --no-banner --redact --source .
  scan semgrep semgrep semgrep scan --config p/default --metrics off --quiet
  if [ -d .github/workflows ]; then scan zizmor zizmor zizmor --offline .github/workflows; fi
} | tee "$out/recon.md"

echo
echo "Results in $out (recon.md, files.txt, scan-*.txt)"
