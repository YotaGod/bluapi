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

- **Node.js `>=20`:** Required by the agent helper scripts (`skills/bluapi/scripts/*.mjs`: preflight, runner normalization, secret redaction, report/inventory rendering, artifact validation). Generated test suites under `tests/api/` use each project's native language/runner and stay self-contained without Node.js dependencies.
- **Linux / macOS:** `bash`, `curl`, `mktemp`
- **Windows:** PowerShell 5.1+ or PowerShell 7+ (Note: `install.ps1` preserves UTF-8 BOM vs. UTF-8 no-BOM on `AGENTS.md`/`CLAUDE.md`; legacy non-UTF-8 encodings are not preserved).
- **Target Project Test Runner (for `full-run`):** Playwright (`playwright.request.newContext()`), Vitest, Jest + `supertest`, `pytest` + `httpx`, PHPUnit/Pest, `go test`, Rust `cargo test`, .NET `dotnet test`, Java/Kotlin JUnit 5, Ruby `rspec`, or Node's built-in `node --test`.

---

## Supported Agents & Vibe-Coding Tools

| Agent / Tool | Project Scope (`--scope project`) | Global Scope (`--scope global`) |
|---|---|---|
| `codex` | `.codex/skills/bluapi` | `~/.codex/skills/bluapi` |
| `claude` | `.claude/skills/bluapi` | `~/.claude/skills/bluapi` |
| `antigravity` | `.agent/skills/bluapi` | `~/.gemini/antigravity/skills/bluapi` |
| `opencode` | `.opencode/skills/bluapi` | `~/.config/opencode/skills/bluapi` |
| `cursor` | `.cursor/skills/bluapi` | `~/.cursor/skills/bluapi` |
| `windsurf` | `.windsurf/skills/bluapi` | `~/.codeium/windsurf/skills/bluapi` |
| `copilot` | `.github/skills/bluapi` | `~/.copilot/skills/bluapi` |
| `cline` | `.cline/skills/bluapi` | `~/.cline/skills/bluapi` |
| `universal` (Roo Code, Amp, exported Bolt/Lovable/v0/Replit repos) | `.agents/skills/bluapi` | `~/.agents/skills/bluapi` |
| Custom (`--target` / `-Target`) | `<dir>` | `<dir>` |

When `--scope project` is used without `--target`, `AGENTS.md`, `CLAUDE.md`, and/or `.github/copilot-instructions.md` are synced dynamically to list only the agents currently installed (and stale `bluapi` blocks are removed even if no agents remain). Projects created in browser tools (**Lovable / Bolt.new / v0 / Replit**) should be exported or opened in a local workspace/IDE so the backend server and test runner can execute safely in Stages 5–6.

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

When installing into a project (`--scope project`), run the installer from **your target project's root directory** (or pass `--target <dir>` / `-Target <dir>`):

```bash
# 1. Clone bluapi once
git clone https://github.com/YotaGod/bluapi.git /tmp/bluapi

# 2. Run from your target project root
cd /path/to/your-target-project
/tmp/bluapi/scripts/install.sh --scope project --agent all --dry-run
/tmp/bluapi/scripts/install.sh --scope project --agent codex
/tmp/bluapi/scripts/install.sh --scope project --agent opencode

# Or install directly into a specific directory from anywhere
/tmp/bluapi/scripts/install.sh --target /path/to/your-target-project/.codex/skills/bluapi
```

```powershell
# Windows (PowerShell) — run from your target project root
cd C:\path\to\your-target-project
C:\path\to\bluapi\scripts\install.ps1 -Scope project -Agent all -DryRun
C:\path\to\bluapi\scripts\install.ps1 -Scope project -Agent universal
```

---

## Uninstall

```bash
# Linux / macOS (from target project root for --scope project)
/path/to/bluapi/scripts/install.sh --scope project --agent all --uninstall
```

```powershell
# Windows (PowerShell)
C:\path\to\bluapi\scripts\install.ps1 -Scope project -Agent all -Uninstall
```

---

## Troubleshooting

- **Ownership & Type Guard:** Both installers refuse to overwrite or delete a non-directory path (e.g. a regular file) or a non-empty directory that does not contain `SKILL.md` with `name: bluapi`.
- **Failed Download Rollback:** Downloads are staged in a temporary directory and verified before swapping; upgrades back up the existing skill directory (including hidden files) and restore it on failure.
- **Multi-Agent `AGENTS.md` Sync:** Installing `codex` then `opencode` lists both paths in `AGENTS.md`; uninstalling one preserves the remaining path, and stale blocks are removed automatically.

---

## Repository Layout

- `skills/bluapi/SKILL.md` & `skills/bluapi/references/`: Core 6-stage lifecycle, discovery rules, frontend cross-check, test patterns, and templates (with Target Safety Preflight, Regression Delta, and OpenAPI/GraphQL support).
- `skills/bluapi/scripts/`: Zero-dependency Node.js ESM helpers (`redact.mjs`, `node-json-reporter.mjs`, `runner-results.mjs`, `aggregate-report.mjs`, `render-report.mjs`, `validate-artifacts.mjs`, `safety-preflight.mjs`) installed alongside the skill.
- `scripts/install.sh` & `scripts/install.ps1`: Cross-platform atomic installers with ownership guard and `--uninstall`.
- `tests/`: Static validator (`validate.py`), helper unit tests (`test-helpers.mjs`), scenarios, `express-sample`, `graphql-openapi-sample`, and `python-sample` fixtures.

---

## License

MIT — see [LICENSE](LICENSE).
