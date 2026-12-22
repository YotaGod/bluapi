# API Inventory Template

Write the verified API inventory to:

```text
blu-result/bluapi/api-inventory.md
```

**Lifecycle & Stable ID Rules:**
1. Update `Inventory Status` across stages: `Draft` (after Stage 2) -> `Cross-Checked` (after Stage 3) -> `Finalized` (after Stage 5 `full-run`).
2. Preserve existing `EP-xxx` IDs for matching `method + full path` (or GraphQL operation). Move deleted or relocated endpoints to `Removed / Moved Endpoints` instead of reusing their IDs.

---

```markdown
# API Inventory

## Runtime Context (Static — Not Executed)
- **Target Project:** <project name / path>
- **Execution Mode:** <discovery-only | crosscheck-only | generate-only | full-run>
- **Inventory Status:** <Draft | Cross-Checked | Finalized>
- **Scope:** <Full Backend | prefix/module scope>
- **Framework:** <Express.js | NestJS | Next.js | FastAPI | Django | Laravel | Rails | Go | Spring | ASP.NET | GraphQL>
- **Expected Base URL / Port:** <http://127.0.0.1:3000> (`<file:line>` or `"unverified"`)
- **Start Command:** `<command>` (`<file:line>` or `"unverified"`)
- **Required Environment Variables:** `<var1, var2>` (`<.env.example:line>` or `"unverified"`)
- **Discovery Timestamp:** <YYYY-MM-DD HH:MM:SS TZ>
- **Codebase Map Used:** `<blu-result/bluarc/codebase-map.md | .agents/codebase-map.md | manual scan>`

## Summary
- **Total Endpoints Discovered:** <count>
- **Public Endpoints:** <count>
- **Protected Endpoints:** <count>
- **UI Blind-Spot Mismatches Found:** <count>
- **Unverified Contract Items:** <count>

## Endpoint Index

| ID | Method | Full Path | Auth | Ownership / Role | Status Codes | Test IDs | Test Status | Source |
|----|--------|-----------|------|------------------|--------------|----------|-------------|--------|
| `EP-001` | `POST` | `/api/auth/register` | Public | None | `201`, `400` | `T-001..T-002` | `PASS` | `src/routes/auth.js:4` |
| `EP-002` | `DELETE` | `/api/notes/:id` | Bearer JWT | Owner (`userId === req.user.id`) | `204`, `401`, `403`, `404` | `T-003..T-006` | `FAIL` | `src/routes/notes.js:24` |

## Frontend API Call Cross-Check (UI Blind Spots)

| Mismatch ID | Type | Severity | Confidence | Frontend Call Site | Backend Target | Mapped Test ID | Details |
|---|---|---|---|---|---|---|---|
| `UI-001` | `MISSING_ENDPOINT` | `High` | `High` | `frontend/apiClient.js:13` | None | `T-007` | Calls `POST /api/notes/archive` (404 risk) |
| `UI-002` | `UNVERIFIED_CALL` | `Info` | `Low` | `frontend/dynamic.js:8` | `unverified` | — | Computed URL via proxy/BFF config |

## Endpoint Contract Details

### `EP-001` — `POST /api/auth/register`
- **Source:** `src/app.js:8` -> `src/routes/auth.js:4`
- **Auth:** Public
- **Authorization / Ownership:** None
- **Request Contract:**
  - Body: `email` (`string`, required), `password` (`string`, required, min 8 chars) — `src/routes/auth.js:6`
- **Response Contract:**
  - `201`: `{ id, email }` — `src/routes/auth.js:9`
  - `400`: `{ error }` — `src/routes/auth.js:7`

## Removed / Moved Endpoints
- None (or list retired `EP-xxx` IDs with reason so IDs are never recycled).
```
