# bluapi

**Evidence-Based API Discovery & Testing Skill** for AI coding agents (Codex, Claude Code, and Antigravity).

`bluapi` prevents AI agents from guessing endpoints, fabricating payloads, or claiming unverified test passes. It inspects your actual backend source code, builds an exhaustive Endpoint Inventory Matrix, generates contract-verified API tests, runs them with live verbose output, and writes numbered markdown reports.

---

## Core Lifecycle

1. **Step 1 — Context & Endpoint Discovery**
   - Reads `.agents/codebase-map.md` first if `bluarc` is present.
   - Otherwise scans backend routes, controllers, schemas, and middleware using `references/discovery-rules.md`.
2. **Step 2 — Contract & Auth Verification**
   - Verifies exact HTTP methods, full mounted paths, request/response schemas, validation rules, and auth/ownership checks directly from source files.
   - Zero fabrication: every assertion must trace to verified code.
3. **Step 3 — Exhaustive API Test Generation**
   - Builds an **Endpoint Inventory Matrix** covering 100% of discovered endpoints.
   - Generates tests for Happy Path (`200`/`201`/`204`), Validation (`400`/`422`), Auth (`401`), Ownership/RBAC (`403`), and Not Found (`404`) using `references/api-test-patterns.md`.
   - Acquires auth tokens dynamically via actual register/login endpoints.
4. **Step 4 — Live Execution & Numbered Reporting**
   - Prints the endpoint list, ensures `.bluapi/` is in `.gitignore`, and runs tests with live verbose output (`--reporter=list` / `--reporter=verbose` / `pytest -v`).
   - Saves numbered reports to `.bluapi/reports/run test (X).md` (`N + 1` numbering starting at `1`).
   - Reports server startup or execution failures honestly without faking passes.

---

## Supported Stacks & Test Runners

- **Backend Frameworks:** Express.js (and Fastify/Koa/Hono), Next.js API Routes (App & Pages Router), FastAPI, Laravel, Go (`net/http`, Gin, Echo, Chi, Fiber), and GraphQL.
- **Test Runners:** Playwright (`APIRequestContext`), Vitest (`fetch`/`supertest`), and Python `pytest` + `httpx`.

---

## Installation

### Linux / macOS (Bash)

```bash
# Install globally for all supported agents (Codex, Claude, Antigravity)
curl -fsSL https://raw.githubusercontent.com/YotaGod/bluapi/main/scripts/install.sh | bash

# Install into the current project and update AGENTS.md / CLAUDE.md
./scripts/install.sh --scope project --agent all

# Preview planned changes without writing files
./scripts/install.sh --scope project --dry-run

# Upgrade an existing installation
./scripts/install.sh --scope global --upgrade
```

### Windows (PowerShell)

```powershell
# Install globally for all supported agents
.\scripts\install.ps1 -Scope global -Agent all

# Install into the current project and update AGENTS.md / CLAUDE.md
.\scripts\install.ps1 -Scope project -Agent all

# Preview planned changes without writing files
.\scripts\install.ps1 -Scope project -DryRun

# Upgrade an existing installation
.\scripts\install.ps1 -Scope global -Upgrade
```

---

## Repository Structure

```text
bluapi/
├── skills/bluapi/
│   ├── SKILL.md
│   └── references/
│       ├── discovery-rules.md
│       ├── api-test-patterns.md
│       └── report-template.md
├── scripts/
│   ├── install.sh
│   └── install.ps1
├── tests/scenarios/
│   └── api-discovery-and-test.md
├── README.md
├── CHANGELOG.md
├── LICENSE
└── .gitignore
```

## License

MIT — see [LICENSE](LICENSE).
