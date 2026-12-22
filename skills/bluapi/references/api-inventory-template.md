# API Inventory Template

Write the verified API inventory to:

```text
blu-result/bluapi/api-inventory.md
```

**Stable Endpoint ID Rule:** Before writing, read any existing `blu-result/bluapi/api-inventory.md` and preserve existing IDs (`EP-001`, ...) for matching `method + full path` (or GraphQL operation). Assign new IDs only to newly discovered endpoints.

---

```markdown
# API Inventory

## Runtime Context (Static — Not Executed)
- **Target Project:** <project name / path>
- **Scope:** <Full Backend | prefix/module scope>
- **Framework:** <Express.js | Next.js | FastAPI | Laravel | Go | GraphQL>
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
| `EP-001` | `POST` | `/api/auth/register` | Public | None | `201`, `400`, `409` | `T-001..T-003` | `PASS` | `src/routes/auth.js:4` |
| `EP-002` | `DELETE` | `/api/notes/:id` | Bearer JWT | Owner (`userId === req.user.id`) | `204`, `401`, `403`, `404` | `T-004..T-008` | `FAIL` | `src/routes/notes.js:24` |

## Frontend API Call Cross-Check (UI Blind Spots)

| Mismatch ID | Type | Frontend Call Site | Backend Target | Details |
|---|---|---|---|---|
| `UI-001` | `MISSING_ENDPOINT` | `frontend/apiClient.js:18` (`POST /api/notes/archive`) | None | Endpoint does not exist in backend (404 risk) |
| `UI-002` | `PAYLOAD_MISMATCH` | `frontend/apiClient.js:24` (`POST /api/notes`) | `src/routes/notes.js:14` | Sends `{ text }` instead of required `{ title }` (400 risk) |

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
```
