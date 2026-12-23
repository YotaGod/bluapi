#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/YotaGod/bluapi"
REPO_RAW_BASE="${BLUAPI_RAW_BASE:-https://raw.githubusercontent.com/YotaGod/bluapi/main}"
SCOPE="global"
AGENT="all"
CUSTOM_TARGET=""
DRY_RUN=false
UPGRADE=false
UNINSTALL=false

usage() {
  cat <<'EOF'
bluapi installer (Linux/macOS)

Usage:
  install.sh [options]

Options:
  --scope <project|global>                              Install into current project or user home (default: global)
  --agent <all|codex|claude|antigravity|opencode|cursor|windsurf|copilot|cline|universal>
                                                        Target AI agent directory (default: all)
  --target <dir>                                        Install into a custom target directory (overrides --agent)
  --dry-run                                             Show planned actions without writing files
  --upgrade                                             Overwrite existing bluapi skill files and clean stale files
  --uninstall                                           Remove installed bluapi skill files for selected scope/agent
  --help                                                Show this help message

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
    --target)
      require_value "$1" "${2:-}"
      CUSTOM_TARGET="$2"
      shift 2
      ;;
    --target=*)
      CUSTOM_TARGET="${1#*=}"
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
    --uninstall)
      UNINSTALL=true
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
  all|codex|claude|antigravity|opencode|cursor|windsurf|copilot|cline|universal) ;;
  *)
    echo "Invalid --agent '$AGENT'. Must be 'all', 'codex', 'claude', 'antigravity', 'opencode', 'cursor', 'windsurf', 'copilot', 'cline', or 'universal'." >&2
    exit 1
    ;;
esac

if ! SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd)"; then
  SCRIPT_DIR="$(pwd)"
fi
if ! REPO_ROOT="$(cd "$SCRIPT_DIR/.." 2>/dev/null && pwd)"; then
  REPO_ROOT="$SCRIPT_DIR"
fi
LOCAL_SKILL_DIR="$REPO_ROOT/skills/bluapi"

USE_LOCAL=false
if [[ "${BLUAPI_FORCE_REMOTE:-0}" != "1" && -f "$LOCAL_SKILL_DIR/SKILL.md" ]]; then
  USE_LOCAL=true
fi

FILES=(
  "SKILL.md"
  "references/discovery-rules.md"
  "references/frontend-crosscheck.md"
  "references/api-inventory-template.md"
  "references/api-test-patterns.md"
  "references/report-template.md"
  "scripts/README.md"
  "scripts/redact.mjs"
  "scripts/node-json-reporter.mjs"
  "scripts/runner-results.mjs"
  "scripts/aggregate-report.mjs"
  "scripts/render-report.mjs"
  "scripts/validate-artifacts.mjs"
  "scripts/safety-preflight.mjs"
)

get_targets() {
  if [[ -n "$CUSTOM_TARGET" ]]; then
    printf '%s\n' "$CUSTOM_TARGET"
    return 0
  fi

  local targets=()
  if [[ "$SCOPE" == "project" ]]; then
    [[ "$AGENT" == "all" || "$AGENT" == "codex" ]] && targets+=(".codex/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "claude" ]] && targets+=(".claude/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "antigravity" ]] && targets+=(".agent/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "opencode" ]] && targets+=(".opencode/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "cursor" ]] && targets+=(".cursor/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "windsurf" ]] && targets+=(".windsurf/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "copilot" ]] && targets+=(".github/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "cline" ]] && targets+=(".cline/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "universal" ]] && targets+=(".agents/skills/bluapi")
  else
    [[ "$AGENT" == "all" || "$AGENT" == "codex" ]] && targets+=("$HOME/.codex/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "claude" ]] && targets+=("$HOME/.claude/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "antigravity" ]] && targets+=("$HOME/.gemini/antigravity/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "opencode" ]] && targets+=("$HOME/.config/opencode/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "cursor" ]] && targets+=("$HOME/.cursor/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "windsurf" ]] && targets+=("$HOME/.codeium/windsurf/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "copilot" ]] && targets+=("$HOME/.copilot/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "cline" ]] && targets+=("$HOME/.cline/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "universal" ]] && targets+=("$HOME/.agents/skills/bluapi")
  fi
  printf '%s\n' "${targets[@]}"
}

stage_files() {
  local staging_dir="$1"
  for rel_file in "${FILES[@]}"; do
    local stage_file="$staging_dir/$rel_file"
    mkdir -p "$(dirname "$stage_file")"
    if [[ "$USE_LOCAL" == true ]]; then
      cp -f "$LOCAL_SKILL_DIR/$rel_file" "$stage_file"
    else
      if ! curl -fsSL "$REPO_RAW_BASE/skills/bluapi/$rel_file" -o "$stage_file"; then
        echo "Error: Failed to download $REPO_RAW_BASE/skills/bluapi/$rel_file" >&2
        return 1
      fi
    fi

    if [[ ! -s "$stage_file" ]]; then
      echo "Error: Staged file is missing or empty: $rel_file" >&2
      return 1
    fi
  done

  if [[ ! -s "$staging_dir/SKILL.md" ]]; then
    echo "Error: Staged SKILL.md verification failed" >&2
    return 1
  fi
}

is_bluapi_owned_dir() {
  local dir="$1"
  [[ -f "$dir/SKILL.md" ]] && grep -qE '^name:[[:space:]]*bluapi[[:space:]]*$' "$dir/SKILL.md"
}

dir_has_entries() {
  local dir="$1"
  [[ -d "$dir" ]] && [[ -n "$(ls -A "$dir" 2>/dev/null)" ]]
}

install_to_target() {
  local target_dir="$1"
  echo "Installing bluapi -> $target_dir"

  if [[ -e "$target_dir" && ! -d "$target_dir" ]] || [[ -L "$target_dir" && ! -d "$target_dir" ]]; then
    echo "Error: Target '$target_dir' exists and is not a directory." >&2
    return 1
  fi

  if is_bluapi_owned_dir "$target_dir" && [[ "$UPGRADE" == false ]]; then
    echo "  [skip] $target_dir/SKILL.md already exists (use --upgrade to overwrite)"
    return 0
  fi

  if dir_has_entries "$target_dir" && ! is_bluapi_owned_dir "$target_dir"; then
    echo "Error: Refusing to overwrite non-empty directory '$target_dir' not owned by bluapi." >&2
    return 1
  fi

  if [[ "$DRY_RUN" == true ]]; then
    for rel_file in "${FILES[@]}"; do
      echo "  [dry-run] write $target_dir/$rel_file"
    done
    return 0
  fi

  local staging_dir backup_dir=""
  staging_dir="$(mktemp -d)"

  if ! stage_files "$staging_dir"; then
    rm -rf "$staging_dir"
    echo "  [error] Aborted installation for $target_dir; target left untouched." >&2
    return 1
  fi

  if [[ -d "$target_dir" ]]; then
    backup_dir="$(mktemp -d)"
    cp -R "$target_dir/." "$backup_dir/"
    rm -rf "$target_dir"
  fi

  if ! (mkdir -p "$target_dir" && cp -R "$staging_dir/." "$target_dir/"); then
    rm -rf "$target_dir"
    if [[ -n "$backup_dir" && -d "$backup_dir" ]]; then
      mkdir -p "$target_dir"
      cp -R "$backup_dir/." "$target_dir/"
      rm -rf "$backup_dir"
    fi
    rm -rf "$staging_dir"
    echo "  [error] Swap failed for $target_dir; restored previous state." >&2
    return 1
  fi

  [[ -n "$backup_dir" ]] && rm -rf "$backup_dir"
  rm -rf "$staging_dir"

  for rel_file in "${FILES[@]}"; do
    echo "  [ok] $target_dir/$rel_file"
  done
}

uninstall_target() {
  local target_dir="$1"
  echo "Uninstalling bluapi -> $target_dir"

  if [[ -e "$target_dir" && ! -d "$target_dir" ]] || [[ -L "$target_dir" && ! -d "$target_dir" ]]; then
    echo "Error: Refusing to remove '$target_dir' because it is not a directory." >&2
    return 1
  fi

  if [[ ! -d "$target_dir" ]]; then
    echo "  [skip] $target_dir does not exist"
    return 0
  fi

  if dir_has_entries "$target_dir" && ! is_bluapi_owned_dir "$target_dir"; then
    echo "Error: Refusing to remove non-empty directory '$target_dir' not owned by bluapi." >&2
    return 1
  fi

  if [[ "$DRY_RUN" == true ]]; then
    echo "  [dry-run] remove $target_dir"
    return 0
  fi

  rm -rf "$target_dir"
  echo "  [ok] removed $target_dir"
}

remove_bluapi_block_in_place() {
  local file="$1"
  [[ -f "$file" ]] || return 0
  grep -qF "<!-- bluapi:start -->" "$file" || return 0

  if [[ "$DRY_RUN" == true ]]; then
    echo "  [dry-run] remove bluapi block from $file"
    return 0
  fi

  local had_created_marker=false
  if grep -qF "<!-- bluapi:created -->" "$file"; then
    had_created_marker=true
  fi

  local tmp_file
  tmp_file="$(mktemp)"
  awk '
    /<!-- bluapi:start -->/ { skip=1; next }
    /<!-- bluapi:end -->/ { skip=0; next }
    !skip { print }
  ' "$file" > "$tmp_file"

  if [[ "$had_created_marker" == true ]] && [[ -z "$(tr -d '[:space:]' < "$tmp_file")" ]]; then
    rm -f "$tmp_file" "$file"
    echo "  [ok] removed installer-created $file"
    return 0
  fi

  # Write in-place to preserve original permissions and ownership
  cat "$tmp_file" > "$file"
  rm -f "$tmp_file"
  echo "  [ok] removed bluapi block from $file"
}

sync_instruction_file() {
  local file="$1"
  local paths_text="$2"

  if [[ -z "$paths_text" ]]; then
    remove_bluapi_block_in_place "$file"
    return 0
  fi

  local created_marker=""
  if [[ ! -f "$file" ]] || grep -qF "<!-- bluapi:created -->" "$file"; then
    created_marker=$'\n<!-- bluapi:created -->'
  fi

  local block
  block=$(cat <<EOF
<!-- bluapi:start -->${created_marker}
## bluapi — Evidence-Based API Discovery, Cross-Check & Testing Skill
- Use the \`bluapi\` skill (${paths_text}) to discover backend API contracts, cross-check frontend API calls for UI blind spots, generate and run negative/auth API tests, and save honest reports to \`blu-result/bluapi/reports/run test (X).md\`.
- Verify all endpoints, payloads, status codes, and auth/ownership rules from source files with \`file:line\` references, and never report unexecuted or failing tests as passing.
<!-- bluapi:end -->
EOF
)

  if [[ "$DRY_RUN" == true ]]; then
    echo "  [dry-run] sync bluapi block in $file ($paths_text)"
    return 0
  fi

  if [[ -f "$file" ]]; then
    if grep -qF "<!-- bluapi:start -->" "$file"; then
      local tmp_file
      tmp_file="$(mktemp)"
      awk -v new_block="$block" '
        /<!-- bluapi:start -->/ { print new_block; skip=1; next }
        /<!-- bluapi:end -->/ { skip=0; next }
        !skip { print }
      ' "$file" > "$tmp_file"
      cat "$tmp_file" > "$file"
      rm -f "$tmp_file"
    else
      printf '\n%s\n' "$block" >> "$file"
    fi
  else
    mkdir -p "$(dirname "$file")"
    printf '%s\n' "$block" > "$file"
  fi
  echo "  [ok] synced $file"
}

collect_installed_agents_md_paths() {
  local items=()
  [[ -f ".codex/skills/bluapi/SKILL.md" ]] && items+=("\`.codex/skills/bluapi/SKILL.md\`")
  [[ -f ".agent/skills/bluapi/SKILL.md" ]] && items+=("\`.agent/skills/bluapi/SKILL.md\`")
  [[ -f ".opencode/skills/bluapi/SKILL.md" ]] && items+=("\`.opencode/skills/bluapi/SKILL.md\`")
  [[ -f ".cursor/skills/bluapi/SKILL.md" ]] && items+=("\`.cursor/skills/bluapi/SKILL.md\`")
  [[ -f ".windsurf/skills/bluapi/SKILL.md" ]] && items+=("\`.windsurf/skills/bluapi/SKILL.md\`")
  [[ -f ".cline/skills/bluapi/SKILL.md" ]] && items+=("\`.cline/skills/bluapi/SKILL.md\`")
  [[ -f ".agents/skills/bluapi/SKILL.md" ]] && items+=("\`.agents/skills/bluapi/SKILL.md\`")

  local out=""
  local item
  for item in "${items[@]}"; do
    if [[ -n "$out" ]]; then
      out+=", $item"
    else
      out="$item"
    fi
  done
  echo "$out"
}

collect_installed_claude_md_paths() {
  if [[ -f ".claude/skills/bluapi/SKILL.md" ]]; then
    echo "\`.claude/skills/bluapi/SKILL.md\`"
  fi
}

collect_installed_copilot_md_paths() {
  if [[ -f ".github/skills/bluapi/SKILL.md" ]]; then
    echo "\`.github/skills/bluapi/SKILL.md\`"
  fi
}

sync_project_instruction_files() {
  AGENTS_PATHS="$(collect_installed_agents_md_paths)"
  CLAUDE_PATHS="$(collect_installed_claude_md_paths)"
  COPILOT_PATHS="$(collect_installed_copilot_md_paths)"
  if [[ -n "$AGENTS_PATHS" || -f "AGENTS.md" ]]; then
    sync_instruction_file "AGENTS.md" "$AGENTS_PATHS"
  fi
  if [[ -n "$CLAUDE_PATHS" || -f "CLAUDE.md" ]]; then
    sync_instruction_file "CLAUDE.md" "$CLAUDE_PATHS"
  fi
  if [[ -n "$COPILOT_PATHS" || -f ".github/copilot-instructions.md" ]]; then
    sync_instruction_file ".github/copilot-instructions.md" "$COPILOT_PATHS"
  fi
}

if [[ "$UNINSTALL" == true ]]; then
  while IFS= read -r target; do
    [[ -n "$target" ]] && uninstall_target "$target"
  done < <(get_targets)

  if [[ "$SCOPE" == "project" && -z "$CUSTOM_TARGET" ]]; then
    sync_project_instruction_files
  fi

  echo "Done ($REPO_URL)."
  exit 0
fi

while IFS= read -r target; do
  [[ -n "$target" ]] && install_to_target "$target"
done < <(get_targets)

if [[ "$SCOPE" == "project" && -z "$CUSTOM_TARGET" ]]; then
  echo "Syncing project agent instruction files..."
  sync_project_instruction_files
fi

echo "Done ($REPO_URL)."
