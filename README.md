# bluapi

**Evidence-Based API Discovery, UI Blind-Spot Cross-Check & Testing Skill** for AI coding agents.

`bluapi` operates on the **API / HTTP / GraphQL layer** to eliminate UI blind spots, automate negative and auth/ownership testing, and produce repeatable API test scripts plus honest execution reports.

---

## Core 6-Stage Lifecycle

1. **Stage 1 — Discovery:** Scans backend routes, frontend API call sites, and static runtime context (checking `blu-result/bluarc/codebase-map.md` first if available).
2. **Stage 2 — Contract Verification:** Verifies method, full mounted path, request/response contracts, validation, auth/ownership rules, and all status codes in source code (`file:line`).
3. **Stage 3 — UI Blind-Spot Cross-Check (Static):** Normalizes frontend `fetch`/`axios`/`ky`/React Query/SWR/GraphQL calls and flags missing endpoints (`404`), wrong methods (`405`), payload mismatches (`400`/`422`), and auth/role mismatches (`401`/`403`).
4. **Stage 4 — Test Planning & Generation:** Generates repeatable negative, auth (`401`), IDOR/ownership (`403`), validation (`400`/`422`), and `404` API tests in `tests/api/` (or `tests/bluapi/`) using the project's test runner.
5. **Stage 5 — Live Execution:** Starts the local/test server if needed, waits for health-check, runs tests with verbose output, and cleans up the server process.
6. **Stage 6 — Honest Report & Handoff:** Saves `blu-result/bluapi/api-inventory.md` and `blu-result/bluapi/reports/run test (X).md` (`PASS` / `FAIL` / `BLOCKED`) and ensures `blu-result/` is in `.gitignore`.

---

## Relationship to `blupaw`

- **`bluapi` (API/HTTP/GraphQL layer):** Backend contract discovery, static frontend API call cross-check, direct API test generation & execution, and API reports. Does **not** drive browsers, inspect DOM selectors, or capture UI screenshots.
- **`blupaw` (UI E2E layer):** Browser/desktop/mobile UI journeys, selectors, and screenshots. Does **not** write direct API test suites.
- **Full-Stack Order:** Run `bluapi` first to verify API contracts and surface UI-to-API mismatches; `blupaw` can read `blu-result/bluapi/api-inventory.md` before running UI E2E flows.

---

## Requirements

- **Linux / macOS:** `bash`, `curl`, `mktemp`
- **Windows:** PowerShell 5.1+ or PowerShell 7+
- **Target Project Test Runner (for Stage 4–5):** Playwright, Vitest, Jest + `supertest`, `pytest` + `httpx`, PHPUnit/Pest, `go test`, or Node's built-in test runner.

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

When `--scope project` is used without `--target`, `AGENTS.md` and/or `CLAUDE.md` are synced dynamically to list only the agents currently installed.

---

## Installation

### Remote One-Liner (Public Repository)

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

- **Failed download does not corrupt targets:** Both installers stage files in a temporary directory and verify `SKILL.md` before swapping. Upgrades back up the existing directory and restore it automatically if copying fails.
- **Multi-agent `AGENTS.md` sync:** Installing `codex` then `opencode` automatically lists both paths in `AGENTS.md`; uninstalling one keeps the remaining agent's path.
- **Target directory exists without `SKILL.md`:** Installers check for `<target>/SKILL.md` rather than an empty folder, so interrupted directories are repaired cleanly.

---

## Repository Structure

```text
bluapi/
├── .github/workflows/validate.yml
├── scripts/
│   ├── install.sh
│   └── install.ps1
├── skills/bluapi/
│   ├── SKILL.md
│   └── references/
│       ├── discovery-rules.md
│       ├── frontend-crosscheck.md
│       ├── api-inventory-template.md
│       ├── api-test-patterns.md
│       └── report-template.md
├── tests/
│   ├── validate.py
│   ├── fixtures/express-sample/
│   └── scenarios/api-discovery-and-inventory.md
├── CHANGELOG.md
├── LICENSE
└── README.md
```

## License

MIT — see [LICENSE](LICENSE).
