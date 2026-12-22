---
name: bluapi
description: Discovers actual API endpoints, request/response contracts, validation rules, and auth/ownership semantics from backend source code, producing a verified API inventory. Use when mapping REST/GraphQL endpoints or documenting backend API contracts.
license: MIT
metadata:
  version: "2.0.0"
  author: "bluapi"
---

# bluapi — Evidence-Based API Discovery & Contract Mapping Skill

`bluapi` discovers real API endpoints, request/response contracts, validation rules, and authentication/authorization semantics directly from backend source code, and compiles a verified API inventory at `blu-result/bluapi/api-inventory.md`.

## Scope & Strict Boundaries

### In Scope
- Discovering all REST and GraphQL API endpoints from backend source code.
- Verifying HTTP methods, full mounted paths, request/response contracts, validation rules, status codes, authentication, and authorization/ownership rules.
- Recording relevant runtime context (base URL, port, environment variables, start command) from config/source files **without** starting the server.
- Producing a verified API inventory with stable endpoint IDs and `file:line` source references.

### Out of Scope
`bluapi` **does NOT**:
- Generate test cases or test files.
- Execute test runners, start servers, or run live health-checks.
- Write numbered test execution reports.
- Perform security, quality, performance, or compliance audits.

Use a dedicated testing or audit skill for those tasks.

## Non-Negotiable Rules

1. **Zero Fabrication:** NEVER invent endpoints, HTTP methods, fields, query parameters, status codes, or auth rules. Every documented item MUST cite an exact `file:line` source reference.
2. **Explicit Uncertainty:** Any detail that cannot be confirmed directly from source code MUST be marked `"unverified"` — never guess or fill in plausible defaults.
3. **100% Endpoint Coverage:** Every discovered endpoint in the target backend must be cataloged in `blu-result/bluapi/api-inventory.md` with a stable endpoint ID.
4. **No Live Execution:** Do not start backend servers, run test suites, or send HTTP requests during discovery.

---

## Mandatory 3-Stage Lifecycle

### Stage 1 — Discovery

1. **Check `bluarc` Map First:**
   - Look for `blu-result/bluarc/codebase-map.md` in the target project (falling back to legacy `.agents/codebase-map.md` if present).
   - If present, read it to jump directly to backend entrypoints, route modules, controllers, middleware, and schema/validator files.
2. **Fallback Structure Scan:**
   - If neither `blu-result/bluarc/codebase-map.md` nor `.agents/codebase-map.md` exists, load [`references/discovery-rules.md`](references/discovery-rules.md) and scan the backend structure for the detected stack (Express.js, Next.js API Routes, FastAPI, Laravel, Go, or GraphQL).
3. **Record Runtime Context (Static Only):**
   - Inspect `package.json`, `.env.example`, `pyproject.toml`, `go.mod`, or config files to record the framework, expected base URL/port, required environment variables, and start command. Do not execute the server.

### Stage 2 — Contract Verification

Read the actual route definitions, controllers/handlers, validation schemas, and middleware files for every discovered endpoint. For each endpoint, verify and record with `file:line` citations:

- **Endpoint ID & Signature:** Stable ID (e.g., `EP-001`), HTTP method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) or GraphQL operation (`Query`/`Mutation`), and full mounted path (e.g., `/api/v1/users/:id`).
- **Auth & Authorization Rules:** Public vs. protected (`Bearer` JWT, API key header, session cookie), required roles, and resource ownership checks (e.g., `record.userId === req.user.id`).
- **Request Contract:** Path params, query params, required headers, content-type, required/optional body fields, and validation constraints (types, min/max, enums, regex).
- **Response Contract:** Exact status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `422`) and response payload shapes observed in code.

> If any field, status code, or rule is dynamic or cannot be traced in source files, mark it `"unverified"` and note the source gap.

### Stage 3 — Inventory & Handoff

1. **Write Verified Inventory:**
   Before saving any output, check if `blu-result/` exists at the target project root; if not, create `blu-result/` (and `blu-result/bluapi/`).
   Load [`references/api-inventory-template.md`](references/api-inventory-template.md) and write the complete inventory to:
   `blu-result/bluapi/api-inventory.md`
2. **Git Hygiene (Mandatory):**
   Check the target project's `.gitignore`. If `blu-result/` is not already ignored, safely append `blu-result/` to `.gitignore` (creating `.gitignore` if absent, never overwriting existing entries) so local discovery/test artifacts in `blu-result/` are never committed accidentally.
3. **Handoff to Downstream Skills:**
   `blu-result/bluapi/api-inventory.md` is a neutral, structured contract artifact designed to be consumed by separate downstream skills:
   - **API Testing Skills:** Can read endpoint IDs, paths, payloads, status codes, and auth/ownership rules from `blu-result/bluapi/api-inventory.md` to generate and execute API test suites (saving reports to `blu-result/bluapi/reports/run test (X).md`).
   - **Audit / Review Skills:** Can read auth coverage, unverified markers, and source references from `blu-result/bluapi/api-inventory.md` to conduct security, quality, or compliance reviews.
