# bluapi

**Evidence-Based API Discovery, UI Blind-Spot Cross-Check & Testing Skill** for AI coding agents.

`bluapi` operates on the **API / HTTP / GraphQL layer** to eliminate UI blind spots, automate negative and auth/ownership testing, and produce repeatable API test scripts plus honest execution reports.

---

## Execution Modes

| Mode | Behavior | Server & Tests |
|---|---|---|
| `discovery-only` | Stages 1–2 + draft `blu-result/bluapi/api-inventory.md` | Never started/run |
| `crosscheck-only` | Stages 1–3 + cross-checked `blu-result/bluapi/api-inventory.md` | Never started/run |
| `generate-only` | Stages 1–4 + repeatable test scripts in `tests/api/` | Never started/run |
| `full-run` | Stages 1–6 (live server + tests + finalized inventory + `run test (X).md`) | Executed locally/staging |

---

## Relationship to `blupaw` (One-Way Handoff)

- **`bluapi` (API/HTTP/GraphQL layer):** Backend contract discovery, static frontend API call cross-check, direct API test generation & execution, and API reports. Does **not** drive browsers, inspect DOM selectors, or capture UI screenshots.
- **`blupaw` (UI E2E layer):** Browser/desktop/mobile UI journeys, selectors, and screenshots. Does **not** write direct API test suites.
- **Handoff:** Run `bluapi` first; `blupaw` can read `blu-result/bluapi/api-inventory.md` before running UI E2E flows.

---

## Requirements

- **Linux / macOS:** `bash`, `curl`, `mktemp`
- **Windows:** PowerShell 5.1+ or PowerShell 7+ (Note: `install.ps1` preserves UTF-8 BOM vs. UTF-8 no-BOM on `AGENTS.md`/`CLAUDE.md`; legacy non-UTF-8 encodings are not preserved).
- **Target Project Test Runner (for `full-run`):** Playwright (`playwright.request.newContext()`), Vitest, Jest + `supertest`, `pytest` + `httpx`, PHPUnit/Pest, `go test`, or Node's built-in `node --test`.

---

## Supported Agents

| Agent | Project Scope (`--scope project`) | Global Scope (`--scope global`) |
|---|---|---|
| `codex` | `.codex/skills/bluapi` | `~/.codex/skills/bluapi` |
| `claude` | `.claude/skills/bluapi` | `~/.claude/skills/bluapi` |
| `antigravity` | `.agent/skills/bluapi` | `~/.gemini/antigravity/skills/bluapi` |
| `opencode` | `.opencode/skills/bluapi` | `~/.config/opencode/skills/bluapi` |
| `universal` | `.agents/skills/bluapi` | `~/.agents/skills/bluapi` |
| Custom (`--target` / `-Target`) | `<dir>` | `<dir>` |

When `--scope project` is used without `--target`, `AGENTS.md` and/or `CLAUDE.md` are synced dynamically to list only the agents currently installed (and stale `bluapi` blocks are removed even if no agents remain).

---

## Installation

### Remote One-Liner

```bash
# Linux / macOS
curl -fsSL https://raw.githubusercontent.com/YotaGod/bluapi/main/scripts/install.sh | bash
```

```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/YotaGod/bluapi/main/scripts/install.ps1 | iex
```

### From a Local Clone

```bash
git clone https://github.com/YotaGod/bluapi.git
cd bluapi

./scripts/install.sh --scope project --agent all --dry-run
./scripts/install.sh --scope project --agent codex
./scripts/install.sh --scope project --agent opencode
./scripts/install.sh --scope global --upgrade
```

```powershell
.\scripts\install.ps1 -Scope project -Agent all -DryRun
.\scripts\install.ps1 -Scope project -Agent universal
.\scripts\install.ps1 -Scope global -Upgrade
```

---

## Uninstall

```bash
# Linux / macOS
./scripts/install.sh --scope project --agent all --uninstall
```

```powershell
# Windows (PowerShell)
.\scripts\install.ps1 -Scope project -Agent all -Uninstall
```

---

## Troubleshooting

- **Ownership Guard on Target Directory:** Both installers verify that an existing non-empty target directory contains `SKILL.md` with `name: bluapi` before upgrading or uninstalling, refusing to modify or delete foreign directories.
- **Failed Download Rollback:** Downloads are staged in a temporary directory and verified before swapping; upgrades back up the existing skill directory and restore it on failure.
- **Multi-Agent `AGENTS.md` Sync:** Installing `codex` then `opencode` lists both paths in `AGENTS.md`; uninstalling one preserves the remaining path, and stale blocks are removed automatically.

---

## License

MIT — see [LICENSE](LICENSE).
