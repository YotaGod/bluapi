# API Inventory Template

Write the verified API inventory to:

```text
blu-result/bluapi/api-inventory.md
```

Every endpoint, field, status code, and auth rule MUST include a `file:line` source reference. Mark any detail that cannot be confirmed from source code as `"unverified"`.

---

```markdown
# API Inventory

## Runtime Context (Static — Not Executed)
- **Target Project:** <project name / path>
- **Framework:** <Express.js | Next.js | FastAPI | Laravel | Go | GraphQL>
- **Expected Base URL / Port:** <e.g. http://127.0.0.1:3000> (`<source file:line>` or `"unverified"`)
- **Start Command:** `<command from package.json / README / config>` (`<source file:line>` or `"unverified"`)
- **Required Environment Variables:** `<var1, var2>` (`<.env.example:line>` or `"unverified"`)
- **Discovery Timestamp:** <YYYY-MM-DD HH:MM:SS TZ>
- **Discovery Source Map:** `<blu-result/bluarc/codebase-map.md | .agents/codebase-map.md | manual scan>`

## Summary
- **Total Endpoints Discovered:** <count>
- **Public Endpoints:** <count>
- **Protected Endpoints:** <count>
- **Unverified Contract Items:** <count>

## Endpoint Index

| ID | Method | Full Path | Auth | Ownership / Role | Status Codes | Source |
|----|--------|-----------|------|------------------|--------------|--------|
| `EP-001` | `POST` | `/api/auth/register` | Public | None | `201`, `400`, `409` | `src/routes/auth.js:12` |
| `EP-002` | `GET` | `/api/items/:id` | Bearer JWT | Owner (`userId === req.user.id`) | `200`, `401`, `403`, `404` | `src/routes/items.js:24` |

---

## Endpoint Contract Details

### `EP-001` — `POST /api/auth/register`
- **Source:** `src/routes/auth.js:12` -> `src/controllers/authController.js:8`
- **Auth:** Public (no auth middleware)
- **Authorization / Ownership:** None
- **Request Contract:**
  - Headers: `Content-Type: application/json`
  - Body:
    - `email` (`string`, required, valid email format) — `src/validators/auth.js:5`
    - `password` (`string`, required, min 8 chars) — `src/validators/auth.js:6`
- **Response Contract:**
  - `201`: `{ id, email }` — `src/controllers/authController.js:22`
  - `400`: `{ error }` (validation failure) — `src/validators/auth.js:10`
  - `409`: `{ error }` (duplicate email) — `src/controllers/authController.js:15`

### `EP-002` — `GET /api/items/:id`
- **Source:** `src/routes/items.js:24` -> `src/controllers/itemsController.js:40`
- **Auth:** `Bearer` JWT (`requireAuth` middleware — `src/middleware/auth.js:7`)
- **Authorization / Ownership:** Resource owner only (`item.userId === req.user.id`, else `403` — `src/controllers/itemsController.js:46`)
- **Request Contract:**
  - Path Params: `id` (`string`, required)
  - Headers: `Authorization: Bearer <token>`
- **Response Contract:**
  - `200`: `{ id, name, userId }` — `src/controllers/itemsController.js:49`
  - `401`: `{ error }` (missing/invalid token) — `src/middleware/auth.js:12`
  - `403`: `{ error }` (not owner) — `src/controllers/itemsController.js:47`
  - `404`: `{ error }` (item not found) — `src/controllers/itemsController.js:44`

---

## Handoff Notes for Downstream Skills
- **API Testing Skill:** Consume `Endpoint Index` and `Endpoint Contract Details` above to generate request/response and negative tests (`400`/`422`, `401`, `403`, `404`) without re-scanning routes.
- **Audit / Review Skill:** Inspect `Auth`, `Authorization / Ownership`, and any `"unverified"` markers to evaluate access control completeness and contract gaps.
```
