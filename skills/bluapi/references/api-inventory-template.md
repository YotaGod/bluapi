# API Inventory Template

Write the verified API inventory to:

```text
blu-result/bluapi/api-inventory.md
```

**Lifecycle, Status & Coverage Rules:**
1. Update `Inventory Status` across stages:
   - `Draft` (after Stage 2): Contains Runtime Context, Summary, Endpoint Index (`Test Status: unverified`), and Endpoint Contract Details. Do NOT include `Frontend API Call Cross-Check` or final `PASS` statuses.
   - `Cross-Checked` (after Stage 3 / Stage 4): Adds `Frontend API Call Cross-Check`; `Test Status` remains `unverified`.
   - `Finalized` (after Stage 5 `full-run`): Updates `Test IDs` and `Test Status` from actual execution (`PASS`, `FAIL`, `partial`, or `BLOCKED`).
2. **Valid `Test Status` Values:** `PASS` | `FAIL` | `BLOCKED` | `unverified` | `partial` | `N/A`.
   - `PASS`: All applicable test cases for the endpoint executed and passed.
   - `partial`: Subset passed, but one or more applicable negative/auth cases were skipped or not yet written.
   - `FAIL`: One or more executed cases failed.
   - `BLOCKED`: `0` cases executed for an in-scope endpoint during `full-run` (all tests `SKIP`/`TODO` or server/runner blocker prevented execution).
   - `unverified`: Not yet executed (`discovery-only` / `crosscheck-only` / `generate-only`).
   - `N/A`: Excluded from requested scope or out-of-scope protocol (`gRPC`/binary `WebSocket`/`SOAP`).
3. **Coverage Metrics:**
   - **Endpoints Tested (%):** `(endpoints with >= 1 executed mapped T-xxx test / total endpoints in scope) * 100` (`PASS`/`FAIL` only; `SKIP`/`TODO` and suite/`describe` container events are not executed tests).
   - **Fully Verified Endpoints (%):** `(endpoints with Test Status == PASS / total endpoints in scope) * 100`.
4. **Stable ID Policy:** Preserve existing `EP-xxx` IDs for matching `method + full path` (or GraphQL operation) and preserve `T-xxx` IDs for matching `(EP-xxx / UI-xxx, scenario)`. Every generated test name MUST begin with its `T-xxx` ID (or the documented framework-equivalent mapping in `references/api-test-patterns.md`) so Stage 5 can map runner results deterministically. Move deleted/relocated endpoints to `Removed / Moved Endpoints` instead of reusing IDs.
5. **OpenAPI / Swagger Cross-Verification:** When a spec exists, compare every spec operation/auth/request/response item against source (`file:line`) and fill `## OpenAPI / Swagger Contract Diff` (`match`, `spec-only`, `source-only`, or `mismatch`). Never let a spec override contradictory source; record the discrepancy.
6. **GraphQL Operations:** Inventory every `Query` and `Mutation` operation as its own `EP-xxx` with operation type, auth/ownership per field, `errors[].extensions.code` mapping, and introspection/SDL rules; do not collapse operations into one generic `/graphql` endpoint.

---

```markdown
# API Inventory

## Runtime Context (Static — Not Executed)
- **Target Project:** <project name / path>
- **Execution Mode:** <discovery-only | crosscheck-only | generate-only | full-run>
- **Inventory Status:** <Draft | Cross-Checked | Finalized>
- **Scope:** <Full Backend | prefix/module scope>
- **Framework:** <Express.js | NestJS | Next.js | tRPC | Supabase | SvelteKit | Nuxt | FastAPI | Flask | Django | Laravel | Rails | Go | Rust | Spring | ASP.NET | Dart Frog | Phoenix | Deno | GraphQL>
- **Expected Base URL / Port:** <http://127.0.0.1:3000> (`<file:line>` or `"unverified"`)
- **Start Command:** `<command>` (`<file:line>` or `"unverified"`)
- **Required Environment Variables:** `<only env vars actually read in source>` (`<file:line>` or `"None"`)
- **Discovery Timestamp:** <YYYY-MM-DD HH:MM:SS TZ>
- **Codebase Map Used:** `<blu-result/bluarc/codebase-map.md | .agents/codebase-map.md | manual scan>`

## Summary
- **Total Endpoints Discovered:** <count>
- **Public Endpoints:** <count>
- **Protected Endpoints:** <count>
- **UI Blind-Spot Mismatches Found:** <count>
- **Unverified Static Contract Items:** <count of Stage 2 fields/codes marked "unverified">
- **Non-PASS Endpoints:** <count of endpoints whose Test Status is not PASS>

## Endpoint Index

| ID | Method | Full Path | Auth | Ownership / Role | Status Codes | Test IDs | Test Status | Source |
|---|---|---|---|---|---|---|---|---|
| `EP-001` | `POST` | `/api/auth/register` | Public | None | `201`, `400`, `409` | `T-001..T-003` | `PASS` | `src/routes/auth.js:5` |
| `EP-005` | `DELETE` | `/api/notes/:id` | Bearer JWT | Owner (`existing.userId === req.user.id`) | `204`, `401`, `403`, `404` | `T-013..T-016` | `PASS` | `src/routes/notes.js:24` |

## Frontend API Call Cross-Check (UI Blind Spots)

| Mismatch ID | Type | Severity | Confidence | Frontend Call Site | Backend Target | Mapped Test ID | Details |
|---|---|---|---|---|---|---|---|
| `UI-001` | `MISSING_ENDPOINT` | `High` | `High` | `frontend/apiClient.js:13` | None | `T-012` | Calls `POST /api/notes/archive` (404 risk) |

## Endpoint Contract Details

### `EP-001` — `POST /api/auth/register`
- **Source:** `src/app.js:8` -> `src/routes/auth.js:5`
- **Auth:** Public
- **Authorization / Ownership:** None
- **Request Contract:**
  - Body: `email` (`string`, required), `password` (`string`, required, min 8 chars) — `src/routes/auth.js:7`
- **Response Contract:**
  - `201`: `{ id, email }` — `src/routes/auth.js:15`
  - `400`: `{ error }` — `src/routes/auth.js:8`
  - `409`: `{ error }` — `src/routes/auth.js:11`

## OpenAPI / Swagger Contract Diff
- Spec: <`openapi.yaml` | `swagger.json` | Not present>
- **Result:** <match | differences found | Not present>
- **Spec vs Source Verification:**
  - <Spec entry> -> <source `file:line`> — <match | spec-only | source-only | mismatch details>

| Spec Entry | Source Entry | Status | Details |
|---|---|---|---|
| `<METHOD /path or operation>` | `<file:line or None>` | <match | spec-only | source-only | mismatch> | <notes> |

## GraphQL Operations (only when GraphQL is in scope)
- **Introspection / SDL Rules:** <enabled/disabled per environment, SDL source of truth, depth/complexity limits with `file:line` or "unverified">
- **Error Contract:** <HTTP status + `errors[].extensions.code` mapping verified from source>

| Operation | Type | Auth | Ownership / Role per Field | Error `extensions.code` | Source |
|---|---|---|---|---|---|
| `myNotes` | `Query` | Bearer JWT | Returns only `userId === viewer.id` | `UNAUTHENTICATED` (401-equivalent) | `src/graphql/resolvers.js:12` |
| `deleteNote` | `Mutation` | Bearer JWT | Owner only (`note.userId === viewer.id`) | `FORBIDDEN`, `NOT_FOUND` | `src/graphql/resolvers.js:40` |

## Removed / Moved Endpoints
- None
```
