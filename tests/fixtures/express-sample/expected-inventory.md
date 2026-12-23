# API Inventory

## Runtime Context (Static — Not Executed)
- **Target Project:** `tests/fixtures/express-sample`
- **Execution Mode:** `full-run`
- **Inventory Status:** `Finalized`
- **Scope:** Full Backend
- **Framework:** Express.js (`package.json:9`)
- **Expected Base URL / Port:** `http://127.0.0.1:3000` (`src/app.js:11`, `.env.example:1`)
- **Start Command:** `npm start` -> `node src/app.js` (`package.json:6`)
- **Required Environment Variables:** `PORT` (`src/app.js:11`, `.env.example:1`)
- **Discovery Timestamp:** 2026-12-22 10:55:00 +07:00
- **Codebase Map Used:** `manual scan`

## Summary
- **Total Endpoints Discovered:** 5
- **Public Endpoints:** 2
- **Protected Endpoints:** 3
- **UI Blind-Spot Mismatches Found:** 3
- **Unverified Static Contract Items:** 0
- **Non-PASS Endpoints:** 0

## Endpoint Index

| ID | Method | Full Path | Auth | Ownership / Role | Status Codes | Test IDs | Test Status | Source |
|---|---|---|---|---|---|---|---|---|
| `EP-001` | `POST` | `/api/auth/register` | Public | None | `201`, `400`, `409` | `T-001..T-003`, `T-021..T-023` | `PASS` | `src/routes/auth.js:5` |
| `EP-002` | `POST` | `/api/auth/login` | Public | None | `200`, `401`, `404` (`implicit via Express`) | `T-004..T-005`, `T-017` | `PASS` | `src/routes/auth.js:18` |
| `EP-003` | `GET` | `/api/notes` | Bearer JWT | Filtered to `req.user.id` | `200`, `401` | `T-006..T-007`, `T-018` | `PASS` | `src/routes/notes.js:9` |
| `EP-004` | `POST` | `/api/notes` | Bearer JWT | Bound to `req.user.id` | `201`, `400`, `401` | `T-008..T-011`, `T-019..T-020`, `T-024` | `PASS` | `src/routes/notes.js:14` |
| `EP-005` | `DELETE` | `/api/notes/:id` | Bearer JWT | Owner (`existing.userId === req.user.id`) | `204`, `401`, `403`, `404` | `T-013..T-016` | `PASS` | `src/routes/notes.js:24` |

## Frontend API Call Cross-Check (UI Blind Spots)

| Mismatch ID | Type | Severity | Confidence | Frontend Call Site | Backend Target | Mapped Test ID | Details |
|---|---|---|---|---|---|---|---|
| `UI-001` | `MISSING_ENDPOINT` | `High` | `High` | `frontend/apiClient.js:13` (`POST /api/notes/archive`) | None | `T-012` | Endpoint not registered in `src/app.js:9` / `src/routes/notes.js` (404 risk) |
| `UI-002` | `PAYLOAD_MISMATCH` | `High` | `High` | `frontend/apiClient.js:22` (`POST /api/notes`) | `src/routes/notes.js:14` | `T-010` | Sends `{ text }` instead of required `{ title }` (`src/routes/notes.js:16`, 400 risk) |
| `UI-003` | `AUTH_MISMATCH` | `High` | `High` | `frontend/apiClient.js:31-33` (`DELETE /api/notes/:id`) | `src/routes/notes.js:24` | `T-013` | Omits `Authorization: Bearer` header required by `src/routes/notes.js:7` (401 risk) |

---

## Endpoint Contract Details

### `EP-001` — `POST /api/auth/register`
- **Source:** `src/app.js:8` -> `src/routes/auth.js:5`
- **Auth:** Public
- **Authorization / Ownership:** None
- **Request Contract:**
  - Body: `email` (required — `src/routes/auth.js:7`), `password` (required, `length >= 8` — `src/routes/auth.js:7`)
- **Response Contract:**
  - `201`: `{ id, email }` (`src/routes/auth.js:15`)
  - `400`: `{ error }` (`src/routes/auth.js:8`)
  - `409`: `{ error }` (`src/routes/auth.js:11`)

### `EP-002` — `POST /api/auth/login`
- **Source:** `src/app.js:8` -> `src/routes/auth.js:18`
- **Auth:** Public
- **Authorization / Ownership:** None
- **Request Contract:**
  - Body: `email` (required — `src/routes/auth.js:20`), `password` (required — `src/routes/auth.js:21`)
- **Response Contract:**
  - `200`: `{ token }` (`src/routes/auth.js:24`)
  - `401`: `{ error }` (`src/routes/auth.js:22`)

### `EP-003` — `GET /api/notes`
- **Source:** `src/app.js:9` -> `src/routes/notes.js:9`
- **Auth:** `Bearer` token via `requireAuth` (`src/routes/notes.js:7`, `src/middleware/auth.js:1`)
- **Authorization / Ownership:** Returns only notes where `n.userId === req.user.id` (`src/routes/notes.js:10`)
- **Request Contract:**
  - Headers: `Authorization: Bearer <token>` (`src/middleware/auth.js:2-3`)
- **Response Contract:**
  - `200`: `{ items }` (`src/routes/notes.js:11`)
  - `401`: `{ error }` (`src/middleware/auth.js:4`, `src/middleware/auth.js:8`)

### `EP-004` — `POST /api/notes`
- **Source:** `src/app.js:9` -> `src/routes/notes.js:14`
- **Auth:** `Bearer` token via `requireAuth` (`src/routes/notes.js:7`, `src/middleware/auth.js:1`)
- **Authorization / Ownership:** Sets `userId: req.user.id` (`src/routes/notes.js:19`)
- **Request Contract:**
  - Headers: `Authorization: Bearer <token>` (`src/middleware/auth.js:2-3`)
  - Body: `title` (`string`, required — `src/routes/notes.js:16`)
- **Response Contract:**
  - `201`: `{ id, title, userId }` (`src/routes/notes.js:21`)
  - `400`: `{ error }` (`src/routes/notes.js:17`)
  - `401`: `{ error }` (`src/middleware/auth.js:4`, `src/middleware/auth.js:8`)

### `EP-005` — `DELETE /api/notes/:id`
- **Source:** `src/app.js:9` -> `src/routes/notes.js:24`
- **Auth:** `Bearer` token via `requireAuth` (`src/routes/notes.js:7`, `src/middleware/auth.js:1`)
- **Authorization / Ownership:** Owner only (`existing.userId !== req.user.id` returns `403` — `src/routes/notes.js:29-31`)
- **Request Contract:**
  - Path Params: `id` (`string`, required — `src/routes/notes.js:24`)
  - Headers: `Authorization: Bearer <token>` (`src/middleware/auth.js:2-3`)
- **Response Contract:**
  - `204`: Empty body (`src/routes/notes.js:33`)
  - `401`: `{ error }` (`src/middleware/auth.js:4`, `src/middleware/auth.js:8`)
  - `403`: `{ error }` (`src/routes/notes.js:30`)
  - `404`: `{ error }` (`src/routes/notes.js:27`)

## OpenAPI / Swagger Contract Diff
- Not present (no OpenAPI/Swagger spec found in fixture).

## Removed / Moved Endpoints
- None
