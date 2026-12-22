# API Test Patterns

Use these patterns in **Stage 4 (Test Planning & Generation)** and **Stage 5 (Live Execution)**.

---

## 1. Anti-Production & Data Hygiene Rules

1. **Anti-Production Guard:** NEVER run mutating or destructive tests against production URLs or production databases. Target `localhost`, `127.0.0.1`, a dedicated test DB, or staging—or obtain explicit user confirmation first.
2. **Runner Selection:** Detect and use the project's existing test runner first (Playwright `APIRequestContext`, Vitest, Jest + `supertest`, `pytest` + `httpx`, PHPUnit/Pest, or `go test`). If a stack has no supported runner, document it honestly in the report.
3. **Auth Strategy & Fallbacks:**
   - **Primary:** Dynamically register/login User A (owner), User B (non-owner for `403`/IDOR), and Admin (if role-gated) via actual auth endpoints.
   - **Fallbacks:** Seeded/fixture users, test env credentials (`TEST_USER_A_TOKEN`), static test API key (`x-api-key`), or cookie session + CSRF token fetch.
4. **Unique IDs & Cleanup:** Use per-run unique suffixes (`Date.now()` / `uuid4()`), clean up created records in `afterAll` / teardown, and mark any records that cannot be deleted in the report.
5. **Secret Redaction:** Redact `Authorization` tokens, passwords, API keys, and `Set-Cookie` values in console output and markdown reports (e.g., `Bearer ***REDACTED***`).

---

## 2. Negative & Auth Matrix (Per Endpoint)

| Scenario | Expected Status | How to Test |
|---|---|---|
| Happy Path | `200` / `201` / `204` | Valid auth + valid payload/params |
| Validation | `400` / `422` | Empty body, missing required field, wrong type, boundary violation |
| Unauthenticated | `401` | Missing `Authorization`, malformed `Bearer invalid`, expired JWT |
| Forbidden / IDOR | `403` | User B accessing/modifying User A's resource, or non-admin on admin route |
| Not Found | `404` | Valid-format ID that does not exist (`00000000-0000-0000-0000-000000000000` or `99999999`) |
| Method / Conflict / Rate / Server | `405` / `409` / `429` / `500` | Include whenever present in the verified backend contract |

---

## 3. Playwright `APIRequestContext` (`tests/api/*.api.spec.ts`)

Run with: `npx playwright test tests/api --reporter=list`

```ts
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';
const NON_EXISTENT_ID = '99999999';

test.describe('Notes API', () => {
  let tokenA = '';
  let tokenB = '';
  let noteId = '';
  const suffix = Date.now();

  test.beforeAll(async ({ request }) => {
    const userA = { email: `bluapi_a_${suffix}@example.com`, password: 'StrongPassword123!' };
    const userB = { email: `bluapi_b_${suffix}@example.com`, password: 'StrongPassword123!' };

    await request.post(`${BASE_URL}/api/auth/register`, { data: userA });
    const loginA = await request.post(`${BASE_URL}/api/auth/login`, { data: userA });
    expect(loginA.status()).toBe(200);
    tokenA = (await loginA.json()).token;

    await request.post(`${BASE_URL}/api/auth/register`, { data: userB });
    const loginB = await request.post(`${BASE_URL}/api/auth/login`, { data: userB });
    expect(loginB.status()).toBe(200);
    tokenB = (await loginB.json()).token;
  });

  test('POST /api/notes -> 201 Happy Path', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/notes`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { title: `Note ${suffix}` },
    });
    expect(res.status()).toBe(201);
    noteId = (await res.json()).id;
  });

  test('POST /api/notes -> 400/422 Validation Error', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/notes`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {},
    });
    expect([400, 422]).toContain(res.status());
  });

  test('POST /api/notes -> 401 Missing Token', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/notes`, { data: { title: 'No Auth' } });
    expect(res.status()).toBe(401);
  });

  test('DELETE /api/notes/:id -> 403 IDOR (User B)', async ({ request }) => {
    const res = await request.delete(`${BASE_URL}/api/notes/${noteId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(res.status()).toBe(403);
  });

  test('DELETE /api/notes/:id -> 404 Not Found', async ({ request }) => {
    const res = await request.delete(`${BASE_URL}/api/notes/${NON_EXISTENT_ID}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status()).toBe(404);
  });

  test.afterAll(async ({ request }) => {
    if (noteId && tokenA) {
      await request.delete(`${BASE_URL}/api/notes/${noteId}`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
    }
  });
});
```

---

## 4. Vitest / Jest + `supertest` (`tests/api/*.api.test.ts`)

Run with: `npx vitest run tests/api --reporter=verbose` or `npx jest tests/api --verbose`

```ts
import request from 'supertest';
import app from '../../src/app';

describe('Notes API (supertest)', () => {
  it('GET /api/notes -> 401 without token', async () => {
    const res = await request(app).get('/api/notes');
    expect(res.status).toBe(401);
  });
});
```

---

## 5. Python `pytest` + `httpx` (`tests/api/test_api_*.py`)

Run with: `pytest tests/api -v`

```python
import os
import time
import httpx
import pytest

BASE_URL = os.getenv("API_BASE_URL", "http://127.0.0.1:8000")


@pytest.fixture(scope="module")
def client():
    with httpx.Client(base_url=BASE_URL, timeout=10.0) as c:
        yield c


def test_notes_unauthenticated(client: httpx.Client):
    res = client.get("/api/notes")
    assert res.status_code == 401
```

---

## 6. PHP (PHPUnit / Pest) & Go (`go test`)

- **Laravel (PHPUnit / Pest):** Run `php artisan test --filter=Api` using `$this->actingAs($userB)->deleteJson("/api/notes/{$note->id}")->assertForbidden();`.
- **Go (`net/http/httptest`):** Run `go test -v ./tests/api/...` using `httptest.NewRequest` and `httptest.NewRecorder` (or live test server URL).

---

## 7. GraphQL Test Pattern (`POST /graphql`)

```ts
const res = await request.post(`${BASE_URL}/graphql`, {
  headers: { Authorization: `Bearer ${tokenB}` },
  data: {
    query: `mutation DeleteNote($id: ID!) { deleteNote(id: $id) }`,
    variables: { id: noteIdOwnedByUserA },
  },
});
const body = await res.json();
expect(body.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
```

---

## 8. Server Lifecycle (Stage 5)

1. Check if `BASE_URL` is already listening before starting a new process (handle port-in-use cleanly).
2. If not running, start the backend in the background, redirect stdout/stderr to a temporary log, and poll a verified health/root endpoint with a bounded timeout (e.g. 15–30s).
3. Run the test suite with verbose output.
4. Always terminate the background server process in cleanup/finally, and report `BLOCKED` with exact logs if startup fails.
