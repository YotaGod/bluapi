# API Test Patterns

Use these patterns in **Stage 4 (Test Planning & Generation)** and **Stage 5 (Live Execution)**.

---

## 1. Runner Detection, Hygiene & Guardrails

1. **Runner Detection:** Detect and reuse the project's existing runner (`@playwright/test`, `vitest`, `jest`, `pytest`, `phpunit`/`pest`, `go test`, or Node's built-in `node --test`). If a required test dependency is missing, check whether an existing built-in runner (`node --test` + `fetch`, Python `unittest`) can be used without installing packages; if you add a test dependency, record it in the report.
2. **Never Edit App Source to Pass Tests:** Never alter backend source code just to make a failing API test pass; report the failure with `file:line`.
3. **Anti-Production, DB Safety & Preflight:** Never run mutating tests against production URLs/DBs, and never run migrations or destructive seeds without explicit user permission. Before starting a server or issuing requests, run `<installed-skill>/scripts/safety-preflight.mjs`: default to loopback/private hosts only and reject public/production indicators (`NODE_ENV=production`, `.env.production`, `.env` entries, remote DB URLs) unless the user explicitly opts in.
4. **Isolation, Timeouts, Retries & Verified Cleanup:** Create shared fixtures/resources in `beforeAll` (never rely on test execution order), use unique per-run IDs (`Date.now()` / `uuid4()`), set an explicit timeout on every request/test, and clean up in `finally` / `afterAll` / `t.Cleanup` even when tests fail. Verify cleanup by re-querying or deleting and confirming absence (`204`/`404`/absent from list); record any uncleaned data. Never retry assertion failures; retry transport errors/timeouts at most once and mark the test `flaky` (a retried test never silently turns `FAIL` into `PASS`, and any flaky retry prevents `PASS`). Keep generated project tests in `tests/api/` **self-contained** (no imports pointing at `~/.codex/` or `<installed-skill>/`) so teammates and CI can execute them cleanly.
5. **Response Contract Assertions (Mandatory):** Every test MUST assert status code, `Content-Type`, response shape/required fields/field types, empty body for `204`, error body shape, and absence of sensitive fields (`password`/hash/token) not allowed by the verified contract. See the checklist in Section 3.
6. **Secret Redaction:** Redact `Authorization`, passwords, API keys, cookies, `refresh_token`, `id_token`, `client_secret`, and `set-cookie` (`Bearer ***REDACTED***`) in logs, `Raw Runner Output`, and reports. Use the installed `<installed-skill>/scripts/redact.mjs` helper as the single source of truth.
7. **Test Naming & ID Mapping Contract:** Every generated test title/name MUST begin with its inventory `T-xxx` ID (e.g. `T-008 EP-004 POST /api/notes -> 201 Happy Path`) so Stage 5 maps runner output deterministically. For language identifiers that forbid hyphens, use an equivalent documented mapping: pytest/PHPUnit methods `test_T_xxx_...` -> `T-xxx`, Go subtest names starting with `T-xxx` -> `T-xxx`, Pest test titles starting with `T-xxx` -> `T-xxx`, JUnit/Spring/ASP.NET methods `test_T_xxx_...` -> `T-xxx`. Suite/`describe` titles are containers and never satisfy a `T-xxx` ID. The `T-xxx` IDs in the snippets below are illustrative; replace them with IDs assigned in the project inventory.
8. **Deterministic Helpers:** Normalize runner output with `<installed-skill>/scripts/runner-results.mjs`, aggregate metrics/status with `<installed-skill>/scripts/aggregate-report.mjs`, render Markdown artifacts with `<installed-skill>/scripts/render-report.mjs`, and validate inventory/report consistency with `<installed-skill>/scripts/validate-artifacts.mjs`. Framework statuses `skip`/`fixme`/`todo`/`xfail`/`xpass`/`incomplete` are never `PASS`.

### Runner Status Mapping (implemented by `scripts/runner-results.mjs`)

| Framework / Input | PASS | FAIL | SKIP | TODO / Non-PASS audit flag |
|---|---|---|---|---|
| Node test JSON envelope | `test:pass` | `test:fail` | `skip: true` / `SKIP` | `todo: true` / `TODO`; `kind: "suite"` events dropped |
| Playwright JSON | `expected` / passed result | `unexpected`, `failed`, `timedOut`, `interrupted` | `skipped` + `skip` annotation | `fixme` annotation -> `TODO`; `flaky` retry -> `PASS` + `flaky` flag (overall non-PASS) |
| Jest / Vitest JSON | `passed` | `failed` | `pending`, `skipped`, `disabled` | `todo` -> `TODO` |
| pytest JUnit XML | passed testcase | `failure` / `error` | `skipped` | `pytest.xfail` -> `SKIP` (`xfail` flag); `pytest.xpass` -> `SKIP` (`xpass` flag); never `PASS` |
| Go `go test -json` | `Action: pass` | `Action: fail` | `Action: skip` (`t.Skip`) | Parent tests containing subtests are containers and dropped |
| PHPUnit / Java JUnit XML | passed testcase | `failure` / `error` | `<skipped>` | `incomplete` -> `TODO` (`incomplete` flag); never `PASS` |
| Rust `cargo test` | `ok` (`test: ok`) | `FAILED` (`test: failed`) | `ignored` | Captures `---- <name> stdout ----` error output |
| .NET `dotnet test --logger trx` | `Passed` | `Failed` / `Timeout` / `Aborted` | `NotExecuted` | `Inconclusive` -> `TODO` (`todo` flag); never `PASS` |
| Ruby `rspec --format json` | `passed` | `failed` | `pending` | Pending with `todo`/`unimplemented` -> `TODO`; never `PASS` |
| Dart `dart test --file-reporter=json` | `result: success` | `failure` / `error` | `skipped: true` | Hidden internal test-group events dropped |
| Deno / Elixir (`ExUnit` JUnit XML) | passed testcase | `failure` / `error` | `<skipped>` | Parsed via JUnit XML (`--framework deno` / `--framework exunit`) |

### Machine-Readable Reporter Commands & One-Command CLI Pipeline

| Framework | Reporter Command (write JSON/XML/TRX to `blu-result/` or a temp dir) |
|---|---|
| Playwright | `npx playwright test tests/api --reporter=json > blu-result/playwright-results.json` (or `PLAYWRIGHT_JSON_OUTPUT_NAME=blu-result/playwright-results.json`) |
| Vitest | `npx vitest run tests/api --reporter=json --outputFile=blu-result/vitest-results.json` |
| Jest | `npx jest tests/api --json --outputFile=blu-result/jest-results.json` |
| Node `node --test` | `node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter="<installed-skill>/scripts/node-json-reporter.mjs" --test-reporter-destination=<tmp>/results.json tests/api/*.test.mjs` (emits `{ results: [...] }`; parse with `normalizeRunnerResults(..., { framework: 'node' })`) |
| pytest | `pytest tests/api -v --junitxml=blu-result/pytest-results.xml` |
| Go | `go test -json ./tests/api/... > blu-result/go-results.jsonl` |
| PHPUnit | `vendor/bin/phpunit --log-junit blu-result/phpunit-results.xml tests/Feature/ApiNotesTest.php` |
| Rust `cargo test` | `cargo test --test '*_api*' -- --nocapture > blu-result/cargo-results.txt` (or libtest JSON) |
| .NET `dotnet test` | `dotnet test --logger "trx;LogFileName=results.trx" --results-directory blu-result` |
| Java / Kotlin JUnit 5 | `mvn test` (`target/surefire-reports/TEST-*.xml`) or `./gradlew test` (`build/test-results/test/TEST-*.xml`) |
| Ruby RSpec | `bundle exec rspec spec/api --format json --out blu-result/rspec-results.json` |
| Dart (`Dart Frog` / `Shelf`) | `dart test --file-reporter=json:blu-result/dart-results.jsonl test/api/` |
| Deno (`Fresh` / `Oak`) | `deno test --allow-net --junit-path=blu-result/deno-results.xml tests/api/` |
| Elixir (`Phoenix`) | `mix test test/api/ --formatter JUnitFormatter` (writes JUnit XML; parse with `--framework exunit`) |

Any language can generate `blu-result/bluapi/api-inventory.md` + `run test (N+1).md` + validation in one step (`render-report.mjs` or Python fallback `bluapi_cli.py`):

```bash
node "<installed-skill>/scripts/render-report.mjs" --generate \
  --config bluapi-run.json \
  --runner-output blu-result/results.xml \
  --framework auto \
  --out-dir blu-result/bluapi
```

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

## 3. Response Contract Assertion Checklist (Mandatory for Every Test)

Status-only assertions are insufficient. Every test MUST assert:

1. **HTTP status code:** exact verified status; accept an alternative set only when the contract explicitly documents it.
2. **`Content-Type`:** JSON endpoints return `application/json` (charset allowed); `204`/file endpoints follow their contract.
3. **Shape, required fields & field types:** assert required top-level/nested fields exist, arrays are arrays, and scalar values have the expected type.
4. **Empty body for `204`:** assert the body is empty (`await res.text() === ''`, `response.content == b""`, `assertNoContent()`).
5. **Error body shape:** error responses assert a non-empty documented error field/object (`error`, `message`, `code`, or GraphQL `errors[].extensions.code`).
6. **No sensitive fields:** recursively assert responses contain no `password`, `password_hash`/`passwd`, `secret`, `api_key`, `session`, or `cookie`. A token field is allowed ONLY when the verified contract explicitly returns it (e.g. login); password hashes and unrelated secrets are never acceptable.
7. **Cleanup verification:** delete resources in `finally`/`afterAll` even when a test fails, then re-query (expect `404`/absent from list) or re-delete (`404`) to prove cleanup succeeded; list any uncleaned records.
8. **Timeout & retry discipline:** every request/test has a bounded timeout. Retry only transport errors/timeouts at most once and mark the test `flaky`; never retry assertion failures and never turn `FAIL` into `PASS`.

```js
// Reusable Node/fetch assertions (mirror the helpers in the fixture suite).
async function expectJson(res, expectedStatus) {
  assert.equal(res.status, expectedStatus);
  assert.match(res.headers.get('content-type') || '', /application\/json/i);
  const body = await res.json();
  assertNoSensitiveFields(body);
  return body;
}

async function expectNoContent(res) {
  assert.equal(res.status, 204);
  assert.equal(await res.text(), '');
}

function assertErrorShape(body) {
  assert.ok(body && typeof body === 'object');
  assert.ok(typeof body.error === 'string' || typeof body.message === 'string');
  assert.ok((body.error || body.message).length > 0);
}
```

---

## 4. Playwright `playwright.request.newContext()` (Worker-Scoped)

Run with: `npx playwright test tests/api --reporter=list` (machine-readable: see the reporter table in Section 1).

```ts
import { test, expect, request as pwRequest, APIRequestContext } from '@playwright/test';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';
const SENSITIVE_FIELD = /^(password|password_hash|passwordhash|passwd|secret|token|access_token|refresh_token|id_token|api_key|apikey|session|cookie)$/i;

function assertNoSensitiveFields(value: unknown, allowedKeys: string[] = []): void {
  if (Array.isArray(value)) return value.forEach((item) => assertNoSensitiveFields(item, allowedKeys));
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const allowed = allowedKeys.some((k) => k.toLowerCase() === key.toLowerCase());
    if (!allowed) expect(SENSITIVE_FIELD.test(key), `sensitive field leaked: ${key}`).toBe(false);
    assertNoSensitiveFields(child, allowedKeys);
  }
}

async function expectJson(res: { status(): number; headers(): Record<string, string>; json(): Promise<any> }, status: number, allowedKeys: string[] = []) {
  expect(res.status()).toBe(status);
  expect(res.headers()['content-type'] || '').toContain('application/json');
  const body = await res.json();
  assertNoSensitiveFields(body, allowedKeys);
  return body;
}

function assertErrorShape(body: any) {
  expect(body && typeof body === 'object').toBe(true);
  expect(typeof body.error === 'string' || typeof body.message === 'string').toBe(true);
}

test.describe('Notes API', () => {
  let api: APIRequestContext;
  let tokenA = '';
  let tokenB = '';
  let noteId = '';
  const suffix = Date.now();

  test.beforeAll(async () => {
    api = await pwRequest.newContext({ baseURL: BASE_URL, timeout: 5000 });
    const userA = { email: `a_${suffix}@example.com`, password: 'StrongPassword123!' };
    const userB = { email: `b_${suffix}@example.com`, password: 'StrongPassword123!' };

    expect((await api.post('/api/auth/register', { data: userA })).status()).toBe(201);
    tokenA = (await expectJson(await api.post('/api/auth/login', { data: userA }), 200, ['token'])).token;
    expect((await api.post('/api/auth/register', { data: userB })).status()).toBe(201);
    tokenB = (await expectJson(await api.post('/api/auth/login', { data: userB }), 200, ['token'])).token;

    const created = await api.post('/api/notes', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { title: `Seed ${suffix}` },
    });
    const note = await expectJson(created, 201);
    expect(typeof note.id).toBe('string');
    noteId = note.id;
  });

  test('T-001 EP-004 POST /api/notes -> 400 malformed JSON & wrong Content-Type', async () => {
    const badJson = await api.post('/api/notes', {
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      data: '{invalid-json',
    });
    expect([400, 422]).toContain(badJson.status());
    expect(badJson.headers()['content-type'] || '').toContain('application/json');
    assertErrorShape(await badJson.json());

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
    assertErrorShape(await unauth.json());

    const idor = await api.delete(`/api/notes/${noteId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(idor.status()).toBe(403);
    assertErrorShape(await idor.json());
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
    assertErrorShape(await res.json());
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
    try {
      if (noteId && tokenA) {
        const del = await api.delete(`/api/notes/${noteId}`, {
          headers: { Authorization: `Bearer ${tokenA}` },
        });
        expect(del.status()).toBe(204);
        expect(await del.text()).toBe('');
        // Verify cleanup by re-deleting: must now be 404.
        const verify = await api.delete(`/api/notes/${noteId}`, {
          headers: { Authorization: `Bearer ${tokenA}` },
        });
        expect(verify.status()).toBe(404);
      }
    } finally {
      await api.dispose();
    }
  });
});
```

---

## 5. Node Built-In Runner (`node --test`), Vitest & Jest + `supertest`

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

- **Vitest / Jest + `supertest` (`tests/api/notes.api.test.ts`):** Run `npx vitest run tests/api --reporter=verbose` or `npx jest tests/api --verbose`:

```ts
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app';

describe('Notes API', () => {
  it('T-001 EP-003 GET /api/notes -> 401 without token', async () => {
    const res = await request(app).get('/api/notes').timeout(5000);
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toMatch(/application\/json/i);
    expect(typeof res.body.error).toBe('string');
  });
});
```

---

## 6. Complete Python `pytest` + `httpx` Example (`tests/api/test_api_notes.py`)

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

## 7. PHP (Laravel PHPUnit / Pest), Go (Router Wiring Template) & GraphQL Examples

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

### Vibe-Coder & Multi-Language Patterns (`tRPC`, `Supabase`, `Rust`, `.NET`, `Java`, `Ruby`)

- **tRPC (`@trpc/server`):** Assert `TRPCError` codes (`UNAUTHORIZED`, `BAD_REQUEST` on invalid Zod input, `FORBIDDEN` on IDOR):
```ts
test('T-001 POST /trpc/notes.delete -> 401 UNAUTHORIZED & 403 IDOR', async () => {
  const unauth = await fetch(`${BASE_URL}/trpc/notes.delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'n1' }) });
  expect(unauth.status).toBe(401);
});
```
- **Supabase Edge Functions / RLS (`tests/api/supabase.api.test.mjs`):** Hit the local Supabase Edge Function (`http://127.0.0.1:54321/functions/v1/...`) and PostgREST (`/rest/v1/...`) with `anon` vs User A vs User B JWTs to prove RLS blocks cross-user access (`401`/`403`/empty filtered rows).
- **Rust (`tests/notes_api.rs` — `cargo test`):**
```rust
#[tokio::test]
async fn test_T_001_get_notes_requires_auth() {
    let client = reqwest::Client::new();
    let res = client.get("http://127.0.0.1:3000/api/notes").send().await.unwrap();
    assert_eq!(res.status(), 401);
}
```
- **C# / .NET (`T_001_GetNotes_Returns401`, `dotnet test --logger "trx;LogFileName=results.trx"`):**
```csharp
[Fact]
public async Task T_001_GetNotes_Returns401WithoutToken() {
    var res = await _client.GetAsync("/api/notes");
    Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
}
```
- **Java / Kotlin (`mvn test`, JUnit 5):**
```java
@Test
void test_T_001_getNotes_returns401() throws Exception {
    mockMvc.perform(get("/api/notes")).andExpect(status().isUnauthorized());
}
```
- **Ruby (`rspec --format json`):**
```ruby
RSpec.describe 'Notes API' do
  it 'T-001 GET /api/notes -> 401 unauthenticated' do
    get '/api/notes'
    expect(response).to have_http_status(:unauthorized)
  end
end
```
- **Dart (`dart test --file-reporter=json`):**
```dart
test('T-001 GET /api/notes -> 401 unauthenticated', () async {
  final res = await http.get(Uri.parse('$baseUrl/api/notes'));
  expect(res.statusCode, 401);
});
```
- **Elixir (`ExUnit` — `test/api/notes_api_test.exs`):**
```elixir
test "T-001 GET /api/notes -> 401 unauthenticated", %{conn: conn} do
  conn = get(conn, ~p"/api/notes")
  assert json_response(conn, 401)
end
```
- **Convex / Firebase Functions (HTTP API):** Invoke the local emulator endpoint (`http://127.0.0.1:5001/<proj>/<region>/<fn>` or Convex `/api/query`) with unauthenticated, bad-args (`400`), and unauthorized (`401`/`403`) payloads.

---

## 8. Cross-Platform Server Lifecycle (Stage 5)

1. Check if the target port is already in use before spawning a server; if occupied by an unrelated process, fail cleanly and report `BLOCKED`.
2. Start the server in the background, capture stdout/stderr to a temp log, and poll a verified health/root endpoint with a timeout (e.g. 15–30s).
3. Track the server PID; after tests finish (even on failure), terminate the server and its child processes (`kill -TERM -$PGID` on Linux/macOS; `taskkill /PID <pid> /T /F` on Windows).

---

## 9. Multi-Step Integration Workflows & Intra-Service Chains

Test end-to-end API state transitions and intra-service data propagation across multiple endpoints (e.g., `Register -> Login -> Create Parent -> Create Child / Trigger Webhook -> Query List -> Patch -> Delete -> Confirm 404`) with guaranteed `finally` cleanup:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';

test('T-090 EP-004 Integration Workflow: Create -> Read -> Update -> Delete -> Verify 404', async () => {
  const suffix = `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
  let token = '';
  let noteId = '';

  try {
    // 1. Register & Login
    const creds = { email: `wf_${suffix}@example.com`, password: 'StrongPassword123!' };
    const reg = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(reg.status, 201);

    const login = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(login.status, 200);
    token = (await login.json()).token;
    assert.ok(token);

    // 2. Create -> Read -> Update
    const created = await fetch(`${BASE_URL}/api/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title: `Workflow ${suffix}` }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(created.status, 201);
    const createdBody = await created.json();
    noteId = createdBody.id;

    const fetched = await fetch(`${BASE_URL}/api/notes/${noteId}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(fetched.status, 200);
    assert.equal((await fetched.json()).title, `Workflow ${suffix}`);
  } finally {
    if (noteId && token) {
      await fetch(`${BASE_URL}/api/notes/${noteId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
      const gone = await fetch(`${BASE_URL}/api/notes/${noteId}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(gone.status, 404);
    }
  }
});
```

---

## 10. OWASP API Security Probes

Include security probes tailored to the verified contract. Every probe MUST assert that the server rejects or safely ignores the attack (`< 500`, no stack trace, no sensitive data leaked):

1. **Injection Probes (SQLi / NoSQLi / XSS / Path Traversal):**
   - Payloads: `"' OR '1'='1"`, `{"$ne": null}`, `"<script>alert(1)</script>"`, `"../../etc/passwd"`.
   - Assert status is `400`/`404`/`422` (or safely escaped `200`/`201` if stored as plain text), **never `500`**, and response body never contains SQL syntax errors, stack traces, or `/etc/passwd` contents.
2. **Mass Assignment / Privilege Escalation:**
   - Send `role: "admin"`, `isAdmin: true`, `userId: "other-user"` on registration/profile/resource creation.
   - Assert the privileged field is either rejected (`400`/`403`/`422`) or ignored in the persisted response.
3. **JWT Tampering (`alg: none` & Bad Signature):**
   - Forge an unsigned header `eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.<payload>.` and assert `401 Unauthorized`.
4. **Security Headers & CORS Check:**
   - Assert `X-Content-Type-Options: nosniff` (when configured) and verify `Origin: https://evil.example.com` does not receive a wildcard/reflected `Access-Control-Allow-Origin` combined with `Access-Control-Allow-Credentials: true`.

```js
test('T-091 EP-004 Security Probes: Injection, Mass Assignment & JWT alg=none', async () => {
  // JWT alg=none probe
  const fakePayload = Buffer.from(JSON.stringify({ sub: 'admin', role: 'admin' })).toString('base64url');
  const algNoneToken = `eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.${fakePayload}.`;
  const jwtRes = await fetch(`${BASE_URL}/api/notes`, {
    headers: { Authorization: `Bearer ${algNoneToken}` },
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(jwtRes.status, 401);

  // SQLi / NoSQLi / Path Traversal must never trigger 500 or leak stack traces
  for (const probe of ["' OR '1'='1", '../../etc/passwd', '<script>alert(1)</script>']) {
    const res = await fetch(`${BASE_URL}/api/notes/${encodeURIComponent(probe)}`, {
      headers: { Authorization: `Bearer ${process.env.TEST_TOKEN_A || 'invalid'}` },
      signal: AbortSignal.timeout(5000),
    });
    assert.ok(res.status < 500, `Unexpected 5xx on probe ${probe}: ${res.status}`);
    const text = await res.text();
    assert.doesNotMatch(text, /(SQLITE_ERROR|syntax error at or near|stacktrace|at Object\.)/i);
  }
});
```

---

## 11. Deterministic Fuzz Testing (Crash / `500` Detection)

Use a seeded mutation generator (deterministic across runs) to inject unexpected types, oversized strings, null bytes (`\u0000`), unicode edge cases, and deeply nested JSON. Any unhandled `500` or leaked stack trace fails the test:

```js
function seededMutants() {
  return [
    null,
    '',
    ' ',
    '\u0000\u0007\u001b',
    'A'.repeat(16384),
    '🔥𐍈\u202eRTL',
    -1,
    0,
    Number.MAX_SAFE_INTEGER,
    1e308,
    true,
    [],
    { nested: { deep: { array: [1, { x: null }] } } },
  ];
}

test('T-092 EP-004 Deterministic Fuzz: no 500 crashes on unexpected field mutations', async () => {
  for (const mutant of seededMutants()) {
    const res = await fetch(`${BASE_URL}/api/notes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.TEST_TOKEN_A || 'invalid'}`,
      },
      body: JSON.stringify({ title: mutant, extra: mutant }),
      signal: AbortSignal.timeout(5000),
    });
    assert.ok(res.status < 500, `Server crashed (${res.status}) on mutant: ${JSON.stringify(mutant)?.slice(0, 80)}`);
  }
});
```

---

## 12. Load & Stress Testing (`load-test` / `stress-test` Opt-In Modes)

Only execute Load or Stress benchmarks when the user explicitly requests `load-test` or `stress-test`, and **only after Stage 5 Target Safety Preflight passes**.

- **Preferred External Runner (`k6` when installed):**
  ```js
  // tests/api/load.k6.js
  import http from 'k6/http';
  import { check } from 'k6';

  export const options = {
    stages: [
      { duration: '10s', target: 20 },  // load ramp-up
      { duration: '20s', target: 50 },  // stress peak
      { duration: '10s', target: 0 },
    ],
    thresholds: {
      http_req_failed: ['rate<0.01'],
      http_req_duration: ['p(95)<500'],
    },
  };

  export default function () {
    const res = http.get(`${__ENV.API_BASE_URL || 'http://127.0.0.1:3000'}/api/health`);
    check(res, { 'status is 200': (r) => r.status === 200 });
  }
  ```
- **Zero-Dependency Built-In Node Worker Pool Fallback (when `k6`/`autocannon` is absent):**
  Spawn `vus` concurrent `async` workers for `durationSec` seconds, collect per-request latencies (`p50`, `p95`, `p99`), compute `rps` and `errorRatePct`, and pass the summary object as `performance` in `bluapi-run.json` for `render-report.mjs --generate`.

