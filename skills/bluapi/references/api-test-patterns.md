# API Test Patterns

Use these patterns in **Stage 4 (Test Planning & Generation)** and **Stage 5 (Live Execution)**.

---

## 1. Runner Detection, Hygiene & Guardrails

1. **Runner Detection:** Detect and reuse the project's existing runner (`@playwright/test`, `vitest`, `jest`, `pytest`, `phpunit`/`pest`, `go test`, or Node's built-in `node --test`). If a required test dependency is missing, check whether an existing built-in runner (e.g., `node --test` + `fetch`, Python `unittest`) can be used without installing packages; if you add a test dependency, record it in the report.
2. **Never Edit App Source to Pass Tests:** Never alter backend source code just to make a failing API test pass; report the failure with `file:line`.
3. **Anti-Production & DB Safety:** Never run mutating tests against production URLs/DBs, and never run migrations or destructive seeds without explicit user permission.
4. **Isolation & Cleanup:** Create shared fixtures/resources in `beforeAll` (never rely on test execution order), use unique per-run IDs (`Date.now()` / `uuid4()`), clean up in `afterAll`, and record any uncleaned data.
5. **Secret Redaction:** Redact `Authorization`, passwords, API keys, and cookies (`Bearer ***REDACTED***`) in logs and reports.

---

## 2. Negative, Edge-Case & Auth Scenarios

Include all scenarios applicable to the verified contract:
- **400 / 422 Validation:** Empty body, missing required field, wrong type, boundary min/max (e.g., `password: "short"` or `limit: -1`), invalid enum (`role: "super"`)
- **Malformed JSON & Content-Type:** Raw invalid JSON (`"{bad"`) -> `400`; `Content-Type: text/plain` on JSON endpoint -> `400`/`415`
- **401 Unauthenticated:** Missing `Authorization`, malformed `Bearer invalid`, expired JWT
- **403 Forbidden / IDOR:** User B accessing/modifying User A's resource; non-admin calling admin route
- **404 Not Found:** Valid-format non-existent ID (`00000000-0000-0000-0000-000000000000` or `999999`)
- **405 / 409 / 429 / 500:** Unsupported method (`405`), duplicate resource (`409`), rate limit burst (`429`), unhandled dependency failure (`500` when present in contract)
- **Auth Variants:** API key (`x-api-key: <key>`), Cookie + CSRF (`Cookie` + `X-CSRF-Token`), `multipart/form-data` file upload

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

  test('400 malformed JSON & wrong Content-Type', async () => {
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

  test('401 expired/invalid token & 403 IDOR', async () => {
    const unauth = await api.delete(`/api/notes/${noteId}`, {
      headers: { Authorization: 'Bearer expired.invalid.jwt' },
    });
    expect(unauth.status()).toBe(401);

    const idor = await api.delete(`/api/notes/${noteId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(idor.status()).toBe(403);
  });

  test('405 / 409 / 429 / 500 contract checks (when applicable)', async () => {
    const methodNotAllowed = await api.put('/api/auth/login', { data: {} });
    expect([404, 405]).toContain(methodNotAllowed.status());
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

- **Node Built-In (`node --test`):** Zero external test dependencies; ideal fallback for Node projects:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';

test('POST /api/notes -> 401 without token', async () => {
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

## 5. Python (`pytest` + `httpx`), PHP (`phpunit`/`pest`), Go (`go test`) & GraphQL

- **Python (`pytest tests/api -v`):**
  - Boundary/enum/multipart/cookie+CSRF:

```python
def test_multipart_and_csrf(client, csrf_cookie):
    res = client.post(
        "/api/upload",
        cookies=csrf_cookie["cookies"],
        headers={"X-CSRF-Token": csrf_cookie["token"], "x-api-key": "test-key"},
        files={"file": ("note.txt", b"hello", "text/plain")},
    )
    assert res.status_code in (200, 201)
```

- **PHP (Laravel PHPUnit / Pest):** `php artisan test --filter=Api`
- **Go (`go test -v ./tests/api/...`):** `httptest.NewRequest` / `net/http` client against test server.
- **GraphQL (`POST /graphql`):** GraphQL servers often return **HTTP `200`** with an `errors` array; assert `body.errors?.[0]?.extensions?.code` (e.g., `UNAUTHENTICATED`, `FORBIDDEN`, `BAD_USER_INPUT`).

---

## 6. Cross-Platform Server Lifecycle (Stage 5)

1. Check if the target port is already in use before spawning a server; if occupied by an unrelated process, fail cleanly and report `BLOCKED`.
2. Start the server in the background, capture stdout/stderr to a temp log, and poll a verified health/root endpoint with a timeout (e.g. 15–30s).
3. Track the server PID; after tests finish (even on failure), terminate the server and its child processes:
   - **Linux / macOS:** `kill -TERM -$PGID` (or `kill $PID`).
   - **Windows (PowerShell):** `Stop-Process -Id $Proc.Id -Force` / `taskkill /PID $($Proc.Id) /T /F` so child Node/Python processes do not linger.
