# API Test Patterns

Use these patterns in **Stage 4 (Test Planning & Generation)** and **Stage 5 (Live Execution)**.

---

## 1. Runner Detection, Hygiene & Guardrails

1. **Runner Detection:** Detect and reuse the project's existing runner (`@playwright/test`, `vitest`, `jest`, `pytest`, `phpunit`/`pest`, `go test`, or Node's built-in `node --test`). If a required test dependency is missing, check whether an existing built-in runner (`node --test` + `fetch`, Python `unittest`) can be used without installing packages; if you add a test dependency, record it in the report.
2. **Never Edit App Source to Pass Tests:** Never alter backend source code just to make a failing API test pass; report the failure with `file:line`.
3. **Anti-Production & DB Safety:** Never run mutating tests against production URLs/DBs, and never run migrations or destructive seeds without explicit user permission.
4. **Isolation & Cleanup:** Create shared fixtures/resources in `beforeAll` (never rely on test execution order), use unique per-run IDs (`Date.now()` / `uuid4()`), clean up in `afterAll`, and record any uncleaned data.
5. **Secret Redaction:** Redact `Authorization`, passwords, API keys, and cookies (`Bearer ***REDACTED***`) in logs, `Raw Runner Output`, and reports.
6. **Test Naming & ID Mapping Contract:** Every generated test title/name MUST begin with its inventory `T-xxx` ID (e.g. `T-008 EP-004 POST /api/notes -> 201 Happy Path`) so Stage 5 maps runner output deterministically. For language identifiers that forbid hyphens, use an equivalent documented mapping: pytest/PHPUnit methods `test_T_xxx_...` -> `T-xxx`, Go subtest names starting with `T-xxx` -> `T-xxx`, Pest test titles starting with `T-xxx` -> `T-xxx`. Suite/`describe` titles are containers and never satisfy a `T-xxx` ID. The `T-xxx` IDs in the snippets below are illustrative; replace them with IDs assigned in the project inventory.

---

## 2. Negative, Edge-Case & Auth Scenarios

Include all scenarios applicable to the verified contract:
- **400 / 422 Validation:** Empty body, missing required field, wrong type, boundary min/max, invalid enum
- **Malformed JSON & Content-Type:** Raw invalid JSON (`"{bad"`) -> `400`; `Content-Type: text/plain` on JSON endpoint -> `400`/`415`
- **401 Unauthenticated:** Missing `Authorization`, malformed `Bearer invalid`, expired JWT
- **403 Forbidden / IDOR:** User B accessing/modifying User A's resource; non-admin calling admin route
- **404 Not Found:** Valid-format non-existent ID (`00000000-0000-0000-0000-000000000000` or `999999`)
- **405 / 409 / 429 / 500:** Unsupported method (`405`), duplicate resource (`409`), rate limit burst (`429`), unhandled dependency failure (`500` when present in contract)
- **Auth Variants:** API key (`x-api-key`), Cookie + CSRF (`Cookie` + `X-CSRF-Token`), `multipart/form-data` file upload

---

## 3. Playwright `playwright.request.newContext()` (Worker-Scoped)

Run with: `npx playwright test tests/api --reporter=list`

```ts
import { test, expect, request as pwRequest, APIRequestContext } from '@playwright/test';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';

test.describe('Notes API', () => {
  let api: APIRequestContext;
  let tokenA = '';
  let tokenB = '';
  let noteId = '';
  const suffix = Date.now();

  test.beforeAll(async () => {
    api = await pwRequest.newContext({ baseURL: BASE_URL });
    const userA = { email: `a_${suffix}@example.com`, password: 'StrongPassword123!' };
    const userB = { email: `b_${suffix}@example.com`, password: 'StrongPassword123!' };

    await api.post('/api/auth/register', { data: userA });
    tokenA = (await (await api.post('/api/auth/login', { data: userA })).json()).token;
    await api.post('/api/auth/register', { data: userB });
    tokenB = (await (await api.post('/api/auth/login', { data: userB })).json()).token;

    const created = await api.post('/api/notes', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { title: `Seed ${suffix}` },
    });
    expect(created.status()).toBe(201);
    noteId = (await created.json()).id;
  });

  test('T-001 EP-004 POST /api/notes -> 400 malformed JSON & wrong Content-Type', async () => {
    const badJson = await api.post('/api/notes', {
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      data: '{invalid-json',
    });
    expect([400, 422]).toContain(badJson.status());

    const wrongCt = await api.post('/api/notes', {
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'text/plain' },
      data: 'title=plain',
    });
    expect([400, 415, 422]).toContain(wrongCt.status());
  });

  test('T-002 EP-005 DELETE /api/notes/:id -> 401 invalid token & 403 IDOR', async () => {
    const unauth = await api.delete(`/api/notes/${noteId}`, {
      headers: { Authorization: 'Bearer expired.invalid.jwt' },
    });
    expect(unauth.status()).toBe(401);

    const idor = await api.delete(`/api/notes/${noteId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(idor.status()).toBe(403);
  });

  test('T-003 EP-002 PUT /api/auth/login -> 405 Method Not Allowed (when applicable)', async () => {
    const res = await api.put('/api/auth/login', { data: {} });
    expect([404, 405]).toContain(res.status());
  });

  test('T-004 EP-001 POST /api/auth/register -> 409 Conflict on duplicate registration (when applicable)', async () => {
    const res = await api.post('/api/auth/register', {
      data: { email: `a_${suffix}@example.com`, password: 'StrongPassword123!' },
    });
    expect(res.status()).toBe(409);
  });

const HAS_RATE_LIMIT = process.env.BLUAPI_HAS_RATE_LIMIT === '1';
const HAS_500_PATH = process.env.BLUAPI_HAS_500_PATH === '1';

  test('T-005 EP-002 POST /api/auth/login -> 429 Rate Limit (conditional — only when verified in contract)', async () => {
    test.skip(!HAS_RATE_LIMIT, 'Skipped: no rate limiter verified in backend contract');
    const responses = await Promise.all(
      Array.from({ length: 20 }, () => api.post('/api/auth/login', { data: { email: 'x', password: 'y' } }))
    );
    expect(responses.some((r) => r.status() === 429)).toBe(true);
  });

  test('T-006 EP-001 GET /api/health -> 500 Dependency Failure (conditional — only when verified in contract)', async () => {
    test.skip(!HAS_500_PATH, 'Skipped: no explicit 500 path verified in backend contract');
    const res = await api.get('/api/health?simulateError=true');
    expect(res.status()).toBe(500);
  });

  test.afterAll(async () => {
    if (noteId && tokenA) {
      await api.delete(`/api/notes/${noteId}`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
    }
    await api.dispose();
  });
});
```

---

## 4. Node Built-In Runner (`node --test`), Vitest & Jest + `supertest`

- **Node Built-In (`node --test` — Minimal Fragment):** Zero external test dependencies; see `tests/fixtures/express-sample/tests/api/notes.api.test.mjs` for a complete 24-case suite:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';

test('T-001 EP-004 POST /api/notes -> 401 without token', async () => {
  const res = await fetch(`${BASE_URL}/api/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'No Auth' }),
  });
  assert.equal(res.status, 401);
});
```

- **Vitest / Jest + `supertest`:** Run `npx vitest run tests/api --reporter=verbose` or `npx jest tests/api --verbose`.

---

## 5. Complete Python `pytest` + `httpx` Example (`tests/api/test_api_notes.py`)

Run with: `pytest tests/api -v`

```python
import os
import httpx
import pytest

BASE_URL = os.getenv("API_BASE_URL", "http://127.0.0.1:8000")
API_KEY = os.getenv("TEST_API_KEY", "test-api-key")


@pytest.fixture(scope="module")
def client():
    with httpx.Client(base_url=BASE_URL, timeout=10.0) as c:
        yield c


@pytest.fixture(scope="module")
def csrf_cookie(client: httpx.Client):
    res = client.get("/api/auth/csrf")
    assert res.status_code == 200
    return {
        "cookies": res.cookies,
        "token": res.json().get("csrfToken", ""),
    }


# pytest identifiers cannot contain '-', so test_T_xxx_* maps to T-xxx in Stage 5.
def test_T_001_unauthenticated_returns_401(client: httpx.Client):
    res = client.get("/api/notes")
    assert res.status_code == 401


def test_T_002_multipart_with_csrf_and_api_key(client: httpx.Client, csrf_cookie: dict):
    res = client.post(
        "/api/upload",
        cookies=csrf_cookie["cookies"],
        headers={"X-CSRF-Token": csrf_cookie["token"], "x-api-key": API_KEY},
        files={"file": ("note.txt", b"hello", "text/plain")},
    )
    assert res.status_code in (200, 201)
```

---

## 6. PHP (Laravel PHPUnit / Pest), Go (Router Wiring Template) & GraphQL Examples

### PHP (Laravel Pest — `tests/Feature/ApiNotesTest.php`)
Run with: `php artisan test --filter=ApiNotesTest`

```php
<?php

use App\Models\Note;
use App\Models\User;

it('T-001 DELETE /api/notes/{id} -> 401 unauthenticated and 403 IDOR', function () {
    $owner = User::factory()->create();
    $other = User::factory()->create();
    $note = Note::factory()->create(['user_id' => $owner->id]);

    $this->deleteJson("/api/notes/{$note->id}")->assertUnauthorized();
    $this->actingAs($other)->deleteJson("/api/notes/{$note->id}")->assertForbidden();
    $this->actingAs($owner)->deleteJson("/api/notes/{$note->id}")->assertNoContent();
});
```

### Go (`tests/api/notes_api_test.go` — Router Wiring Template)
Run with: `go test -v ./tests/api/...`

> **Note:** Wire your project's actual `router` (`http.Handler`) into `httptest.NewServer` or `router.ServeHTTP(rec, req)`; never assert against a dummy stub handler.

```go
package api_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	// "yourmodule/internal/router" // import actual app router
)

func TestNotesUnauthenticated(t *testing.T) {
	// appHandler := router.New()
	var appHandler http.Handler // replace with actual app router before running
	if appHandler == nil {
		t.Skip("wire actual project router before executing")
	}

	t.Run("T-001 GET /api/notes -> 401 unauthenticated", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/notes", nil)
		rec := httptest.NewRecorder()
		appHandler.ServeHTTP(rec, req)

		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %d", rec.Code)
		}
	})
}
```

### GraphQL (`POST /graphql` — Self-Contained Query, Mutation & Error Extensions)

```ts
import { test, expect, request as pwRequest, APIRequestContext } from '@playwright/test';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:4000';

test.describe('GraphQL Notes API', () => {
  let api: APIRequestContext;
  let tokenA = '';
  let tokenB = '';
  let noteId = '';
  const suffix = Date.now();

  test.beforeAll(async () => {
    api = await pwRequest.newContext({ baseURL: BASE_URL });
    const regA = await api.post('/graphql', {
      data: {
        query: `mutation Reg($email: String!, $pw: String!) { register(email: $email, password: $pw) { token } }`,
        variables: { email: `gql_a_${suffix}@example.com`, pw: 'StrongPassword123!' },
      },
    });
    tokenA = (await regA.json()).data.register.token;

    const regB = await api.post('/graphql', {
      data: {
        query: `mutation Reg($email: String!, $pw: String!) { register(email: $email, password: $pw) { token } }`,
        variables: { email: `gql_b_${suffix}@example.com`, pw: 'StrongPassword123!' },
      },
    });
    tokenB = (await regB.json()).data.register.token;

    const createRes = await api.post('/graphql', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        query: `mutation Create($title: String!) { createNote(title: $title) { id title } }`,
        variables: { title: `GQL Note ${suffix}` },
      },
    });
    noteId = (await createRes.json()).data.createNote.id;
  });

  test('T-001 POST /graphql -> 200 Happy path query & UNAUTHENTICATED error extension', async () => {
    const okRes = await api.post('/graphql', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { query: `query { myNotes { id title } }` },
    });
    expect(okRes.status()).toBe(200);
    expect((await okRes.json()).data.myNotes.some((n: { id: string }) => n.id === noteId)).toBe(true);

    const unauthRes = await api.post('/graphql', {
      data: { query: `query { myNotes { id } }` },
    });
    expect(unauthRes.status()).toBe(200);
    expect((await unauthRes.json()).errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED');
  });

  test('T-002 POST /graphql IDOR mutation -> 200 FORBIDDEN extension code', async () => {
    const idorRes = await api.post('/graphql', {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: {
        query: `mutation DeleteNote($id: ID!) { deleteNote(id: $id) }`,
        variables: { id: noteId },
      },
    });
    expect(idorRes.status()).toBe(200);
    expect((await idorRes.json()).errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
  });

  test.afterAll(async () => {
    if (noteId && tokenA) {
      await api.post('/graphql', {
        headers: { Authorization: `Bearer ${tokenA}` },
        data: {
          query: `mutation DeleteNote($id: ID!) { deleteNote(id: $id) }`,
          variables: { id: noteId },
        },
      });
    }
    await api.dispose();
  });
});
```

---

## 7. Cross-Platform Server Lifecycle (Stage 5)

1. Check if the target port is already in use before spawning a server; if occupied by an unrelated process, fail cleanly and report `BLOCKED`.
2. Start the server in the background, capture stdout/stderr to a temp log, and poll a verified health/root endpoint with a timeout (e.g. 15–30s).
3. Track the server PID; after tests finish (even on failure), terminate the server and its child processes (`kill -TERM -$PGID` on Linux/macOS; `taskkill /PID <pid> /T /F` on Windows).
