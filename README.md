# bluapi

**Evidence-Based API Discovery & Contract Mapping Skill** for AI coding agents.

`bluapi` discovers real REST and GraphQL endpoints directly from backend source code, verifies request/response contracts, validation rules, and auth/ownership semantics with `file:line` citations, and outputs a neutral `blu-result/bluapi/api-inventory.md` artifact.

> **Scope Note:** `bluapi` is strictly an API discovery and contract-mapping skill. It does **not** generate tests, execute test runners or servers, write numbered test reports, or perform security/performance audits. Separate testing or audit skills can consume `blu-result/bluapi/api-inventory.md` as their input.

---

## Core Lifecycle

1. **Stage 1 — Discovery**
   - Reads `blu-result/bluarc/codebase-map.md` first if `bluarc` is present (falling back to legacy `.agents/codebase-map.md`).
   - Otherwise scans backend routes, controllers, schemas, and middleware using `references/discovery-rules.md`.
   - Records static runtime context (framework, port, env vars, start command) without running the server.
2. **Stage 2 — Contract Verification**
   - Verifies exact HTTP methods, full mounted paths, request/response schemas, validation rules, status codes, and auth/ownership checks from source files.
   - Every claim cites `file:line`; unconfirmable details are marked `"unverified"`.
3. **Stage 3 — Inventory & Handoff**
   - Ensures `blu-result/` exists in the target project root, writes `blu-result/bluapi/api-inventory.md` with stable endpoint IDs (`EP-001`, ...) using `references/api-inventory-template.md`, and ensures `blu-result/` is listed in `.gitignore`.
   - Hands off `blu-result/bluapi/api-inventory.md` to downstream testing or audit skills (which store test reports at `blu-result/bluapi/reports/run test (X).md`).

---

## Requirements

- **Linux / macOS:** `bash`, `curl` (for remote installs), `mktemp`
- **Windows:** PowerShell 5.1+ or PowerShell 7+
- **Repository Access:** Remote one-liner installation fetches files from `https://raw.githubusercontent.com/YotaGod/bluapi/main/...`. While the repository is private or unpublished, anonymous remote downloads will return `404` — clone the repository with authenticated Git first and run the local installer.

---

## Supported Agents

| Agent | Project Scope (`--scope project`) | Global Scope (`--scope global`) |
|-------|-----------------------------------|---------------------------------|
| `codex` | `.codex/skills/bluapi` | `~/.codex/skills/bluapi` |
| `claude` | `.claude/skills/bluapi` | `~/.claude/skills/bluapi` |
| `antigravity` | `.agent/skills/bluapi` | `~/.gemini/antigravity/skills/bluapi` |
| `opencode` | `.opencode/skills/bluapi` | `~/.config/opencode/skills/bluapi` |
| `universal` | `.agents/skills/bluapi` | `~/.agents/skills/bluapi` |
| Custom (`--target` / `-Target`) | `<dir>` | `<dir>` |

When `--scope project` is used without `--target`, `AGENTS.md` and/or `CLAUDE.md` are updated **only** for the agents actually selected, and the instruction block lists only the installed agent paths.

---

## Installation

### From a Local Clone (Recommended)

```bash
git clone https://github.com/YotaGod/bluapi.git
cd bluapi

# Preview planned actions without writing files
./scripts/install.sh --scope project --agent all --dry-run

# Install into the current project for specific agents
./scripts/install.sh --scope project --agent codex
./scripts/install.sh --scope project --agent opencode
./scripts/install.sh --scope project --agent universal

# Install into a custom directory
./scripts/install.sh --target ./my-agent/skills/bluapi

# Upgrade existing installation (cleans stale reference files)
./scripts/install.sh --scope global --upgrade
```

```powershell
# Windows (PowerShell)
.\scripts\install.ps1 -Scope project -Agent all -DryRun
.\scripts\install.ps1 -Scope project -Agent universal
.\scripts\install.ps1 -Target .\my-agent\skills\bluapi
.\scripts\install.ps1 -Scope global -Upgrade
```

### Remote One-Liner (Once Repository Is Public)

> **Prerequisite:** Only works after `https://github.com/YotaGod/bluapi` is publicly accessible.

```bash
curl -fsSL https://raw.githubusercontent.com/YotaGod/bluapi/main/scripts/install.sh | bash
```

---

## Uninstall

Remove installed `bluapi` skill directories (and project `AGENTS.md` / `CLAUDE.md` blocks when using `--scope project`):

```bash
# Linux / macOS
./scripts/install.sh --scope project --agent all --uninstall
./scripts/install.sh --scope global --agent opencode --uninstall
```

```powershell
# Windows (PowerShell)
.\scripts\install.ps1 -Scope project -Agent all -Uninstall
.\scripts\install.ps1 -Scope global -Agent opencode -Uninstall
```

---

## Troubleshooting

- **Remote download returns `404`:** The GitHub repository is still private or the `main` branch has not been pushed. Clone via authenticated Git and run `./scripts/install.sh` or `.\scripts\install.ps1` locally.
- **Failed download does not create broken directories:** Both installers stage downloads in a temporary directory and verify `SKILL.md` and all references before touching the target directory. If a download fails, the target is left untouched.
- **Installer skips when target directory exists:** Installation is considered present only when `<target>/SKILL.md` exists. Use `--upgrade` (`-Upgrade`) to overwrite and remove stale reference files from older versions.

---

## Repository Structure

```text
bluapi/
├── .github/workflows/validate.yml
├── docs/testing-handoff/           # Archived testing docs (outside skill)
├── scripts/
│   ├── install.sh
│   └── install.ps1
├── skills/bluapi/
│   ├── SKILL.md
│   └── references/
│       ├── discovery-rules.md
│       └── api-inventory-template.md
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
