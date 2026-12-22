#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/YotaGod/bluapi"
REPO_RAW_BASE="https://raw.githubusercontent.com/YotaGod/bluapi/main"
SCOPE="global"
AGENT="all"
DRY_RUN=false
UPGRADE=false

usage() {
  cat <<'EOF'
bluapi installer (Linux/macOS)

Usage:
  install.sh [options]

Options:
  --scope <project|global>                Install into current project or user home (default: global)
  --agent <all|codex|claude|antigravity>  Target AI agent directory (default: all)
  --dry-run                               Show planned actions without writing files
  --upgrade                               Overwrite existing bluapi skill files
  --help                                  Show this help message

Repository:
  https://github.com/YotaGod/bluapi
EOF
}

require_value() {
  local flag="$1"
  local value="${2:-}"
  if [[ -z "$value" || "$value" == --* ]]; then
    echo "Missing value for $flag" >&2
    usage
    exit 1
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --scope)
      require_value "$1" "${2:-}"
      SCOPE="$2"
      shift 2
      ;;
    --scope=*)
      SCOPE="${1#*=}"
      shift
      ;;
    --agent)
      require_value "$1" "${2:-}"
      AGENT="$2"
      shift 2
      ;;
    --agent=*)
      AGENT="${1#*=}"
      shift
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --upgrade)
      UPGRADE=true
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 1
      ;;
  esac
done

case "$SCOPE" in
  project|global) ;;
  *)
    echo "Invalid --scope '$SCOPE'. Must be 'project' or 'global'." >&2
    exit 1
    ;;
esac

case "$AGENT" in
  all|codex|claude|antigravity) ;;
  *)
    echo "Invalid --agent '$AGENT'. Must be 'all', 'codex', 'claude', or 'antigravity'." >&2
    exit 1
    ;;
esac

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || pwd)"
LOCAL_SKILL_DIR="$(cd "$SCRIPT_DIR/.." 2>/dev/null && pwd || pwd)/skills/bluapi"

USE_LOCAL=false
if [[ -f "$LOCAL_SKILL_DIR/SKILL.md" ]]; then
  USE_LOCAL=true
fi

FILES=(
  "SKILL.md"
  "references/discovery-rules.md"
  "references/api-test-patterns.md"
  "references/report-template.md"
)

get_targets() {
  local targets=()
  if [[ "$SCOPE" == "project" ]]; then
    [[ "$AGENT" == "all" || "$AGENT" == "codex" ]] && targets+=(".codex/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "claude" ]] && targets+=(".claude/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "antigravity" ]] && targets+=(".agent/skills/bluapi")
  else
    [[ "$AGENT" == "all" || "$AGENT" == "codex" ]] && targets+=("$HOME/.codex/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "claude" ]] && targets+=("$HOME/.claude/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "antigravity" ]] && targets+=("$HOME/.gemini/antigravity/skills/bluapi")
  fi
  printf '%s\n' "${targets[@]}"
}

install_to_target() {
  local target_dir="$1"
  echo "Installing bluapi -> $target_dir"

  if [[ -d "$target_dir" && "$UPGRADE" == false ]]; then
    echo "  [skip] $target_dir already exists (use --upgrade to overwrite)"
    return 0
  fi

  for rel_file in "${FILES[@]}"; do
    local dest_file="$target_dir/$rel_file"
    local dest_parent
    dest_parent="$(dirname "$dest_file")"

    if [[ "$DRY_RUN" == true ]]; then
      echo "  [dry-run] write $dest_file"
      continue
    fi

    mkdir -p "$dest_parent"
    if [[ "$USE_LOCAL" == true ]]; then
      cp -f "$LOCAL_SKILL_DIR/$rel_file" "$dest_file"
    else
      curl -fsSL "$REPO_RAW_BASE/skills/bluapi/$rel_file" -o "$dest_file"
    fi
    echo "  [ok] $dest_file"
  done
}

while IFS= read -r target; do
  [[ -n "$target" ]] && install_to_target "$target"
done < <(get_targets)

append_agent_instructions() {
  local file="$1"
  local marker_start="<!-- bluapi:start -->"
  local block
  block=$(cat <<'EOF'
<!-- bluapi:start -->
## bluapi — Evidence-Based API Discovery & Testing Skill
- Use the `bluapi` skill (`.codex/skills/bluapi/SKILL.md`, `.claude/skills/bluapi/SKILL.md`, or `.agent/skills/bluapi/SKILL.md`) when discovering, generating, or running REST/GraphQL API tests.
- Verify all endpoints, payloads, status codes, and auth rules directly from source files, run tests with live verbose output, ensure `.bluapi/` is in `.gitignore`, and save numbered reports to `.bluapi/reports/run test (X).md`.
<!-- bluapi:end -->
EOF
)

  if [[ -f "$file" ]] && grep -qF "$marker_start" "$file"; then
    echo "  [skip] $file already contains bluapi block"
    return 0
  fi

  if [[ "$DRY_RUN" == true ]]; then
    echo "  [dry-run] append bluapi block to $file"
    return 0
  fi

  if [[ -f "$file" ]]; then
    printf '\n%s\n' "$block" >> "$file"
  else
    printf '%s\n' "$block" > "$file"
  fi
  echo "  [ok] updated $file"
}

if [[ "$SCOPE" == "project" ]]; then
  echo "Updating project agent instruction files..."
  append_agent_instructions "AGENTS.md"
  append_agent_instructions "CLAUDE.md"
fi

echo "Done ($REPO_URL)."
