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
  --agent <all|codex|claude|antigravity|opencode|universal>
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
  all|codex|claude|antigravity|opencode|universal) ;;
  *)
    echo "Invalid --agent '$AGENT'. Must be 'all', 'codex', 'claude', 'antigravity', 'opencode', or 'universal'." >&2
    exit 1
    ;;
esac

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || pwd)"
LOCAL_SKILL_DIR="$(cd "$SCRIPT_DIR/.." 2>/dev/null && pwd || pwd)/skills/bluapi"

USE_LOCAL=false
if [[ "${BLUAPI_FORCE_REMOTE:-0}" != "1" && -f "$LOCAL_SKILL_DIR/SKILL.md" ]]; then
  USE_LOCAL=true
fi

FILES=(
  "SKILL.md"
  "references/discovery-rules.md"
  "references/api-inventory-template.md"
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
    [[ "$AGENT" == "all" || "$AGENT" == "universal" ]] && targets+=(".agents/skills/bluapi")
  else
    [[ "$AGENT" == "all" || "$AGENT" == "codex" ]] && targets+=("$HOME/.codex/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "claude" ]] && targets+=("$HOME/.claude/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "antigravity" ]] && targets+=("$HOME/.gemini/antigravity/skills/bluapi")
    [[ "$AGENT" == "all" || "$AGENT" == "opencode" ]] && targets+=("$HOME/.config/opencode/skills/bluapi")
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

install_to_target() {
  local target_dir="$1"
  echo "Installing bluapi -> $target_dir"

  if [[ -f "$target_dir/SKILL.md" && "$UPGRADE" == false ]]; then
    echo "  [skip] $target_dir/SKILL.md already exists (use --upgrade to overwrite)"
    return 0
  fi

  if [[ "$DRY_RUN" == true ]]; then
    for rel_file in "${FILES[@]}"; do
      echo "  [dry-run] write $target_dir/$rel_file"
    done
    return 0
  fi

  local staging_dir
  staging_dir="$(mktemp -d)"
  trap 'rm -rf "$staging_dir"' RETURN

  if ! stage_files "$staging_dir"; then
    rm -rf "$staging_dir"
    trap - RETURN
    echo "  [error] Aborted installation for $target_dir; target left untouched." >&2
    return 1
  fi

  if [[ -d "$target_dir" && "$UPGRADE" == true ]]; then
    rm -rf "$target_dir/references"
    rm -f "$target_dir/SKILL.md"
  fi

  mkdir -p "$target_dir"
  cp -R "$staging_dir/." "$target_dir/"
  rm -rf "$staging_dir"
  trap - RETURN

  for rel_file in "${FILES[@]}"; do
    echo "  [ok] $target_dir/$rel_file"
  done
}

uninstall_target() {
  local target_dir="$1"
  echo "Uninstalling bluapi -> $target_dir"

  if [[ ! -d "$target_dir" ]]; then
    echo "  [skip] $target_dir does not exist"
    return 0
  fi

  if [[ "$DRY_RUN" == true ]]; then
    echo "  [dry-run] remove $target_dir"
    return 0
  fi

  rm -rf "$target_dir"
  echo "  [ok] removed $target_dir"
}

remove_agent_instructions() {
  local file="$1"
  if [[ ! -f "$file" ]] || ! grep -qF "<!-- bluapi:start -->" "$file"; then
    return 0
  fi

  if [[ "$DRY_RUN" == true ]]; then
    echo "  [dry-run] remove bluapi block from $file"
    return 0
  fi

  local tmp_file
  tmp_file="$(mktemp)"
  awk '
    /<!-- bluapi:start -->/ { skip=1; next }
    /<!-- bluapi:end -->/ { skip=0; next }
    !skip { print }
  ' "$file" > "$tmp_file"
  mv "$tmp_file" "$file"
  echo "  [ok] removed bluapi block from $file"
}

append_agent_instructions() {
  local file="$1"
  local paths_text="$2"
  local marker_start="<!-- bluapi:start -->"
  local block
  block=$(cat <<EOF
<!-- bluapi:start -->
## bluapi — Evidence-Based API Discovery & Contract Mapping Skill
- Use the \`bluapi\` skill (${paths_text}) when discovering backend REST/GraphQL endpoints and mapping verified API contracts.
- Verify all endpoints, payloads, status codes, and auth rules directly from source files with \`file:line\` references, mark unconfirmable details as \`"unverified"\`, and write the inventory to \`blu-result/bluapi/api-inventory.md\`.
<!-- bluapi:end -->
EOF
)

  if [[ -f "$file" ]] && grep -qF "$marker_start" "$file"; then
    if [[ "$UPGRADE" == false ]]; then
      echo "  [skip] $file already contains bluapi block"
      return 0
    fi
    remove_agent_instructions "$file"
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

build_paths_for_agents_md() {
  local items=()
  [[ "$AGENT" == "all" || "$AGENT" == "codex" ]] && items+=('`.codex/skills/bluapi/SKILL.md`')
  [[ "$AGENT" == "all" || "$AGENT" == "antigravity" ]] && items+=('`.agent/skills/bluapi/SKILL.md`')
  [[ "$AGENT" == "all" || "$AGENT" == "opencode" ]] && items+=('`.opencode/skills/bluapi/SKILL.md`')
  [[ "$AGENT" == "all" || "$AGENT" == "universal" ]] && items+=('`.agents/skills/bluapi/SKILL.md`')
  local IFS=", "
  echo "${items[*]}"
}

if [[ "$UNINSTALL" == true ]]; then
  while IFS= read -r target; do
    [[ -n "$target" ]] && uninstall_target "$target"
  done < <(get_targets)

  if [[ "$SCOPE" == "project" && -z "$CUSTOM_TARGET" ]]; then
    if [[ "$AGENT" == "all" || "$AGENT" == "codex" || "$AGENT" == "antigravity" || "$AGENT" == "opencode" || "$AGENT" == "universal" ]]; then
      remove_agent_instructions "AGENTS.md"
    fi
    if [[ "$AGENT" == "all" || "$AGENT" == "claude" ]]; then
      remove_agent_instructions "CLAUDE.md"
    fi
  fi

  echo "Done ($REPO_URL)."
  exit 0
fi

while IFS= read -r target; do
  [[ -n "$target" ]] && install_to_target "$target"
done < <(get_targets)

if [[ "$SCOPE" == "project" && -z "$CUSTOM_TARGET" ]]; then
  echo "Updating project agent instruction files..."
  if [[ "$AGENT" == "all" || "$AGENT" == "codex" || "$AGENT" == "antigravity" || "$AGENT" == "opencode" || "$AGENT" == "universal" ]]; then
    AGENTS_PATHS="$(build_paths_for_agents_md)"
    append_agent_instructions "AGENTS.md" "$AGENTS_PATHS"
  fi
  if [[ "$AGENT" == "all" || "$AGENT" == "claude" ]]; then
    append_agent_instructions "CLAUDE.md" '`.claude/skills/bluapi/SKILL.md`'
  fi
fi

echo "Done ($REPO_URL)."
