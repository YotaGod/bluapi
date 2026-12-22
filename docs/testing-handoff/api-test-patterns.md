# API Test Patterns

Use these patterns in **Step 3 (Exhaustive API Test Generation)** to build complete, deterministic API tests that verify real contracts discovered in Step 2.

---

## 1. Dynamic Auth Token Pattern

Never hardcode static JWTs that expire or depend on seed state. Obtain tokens dynamically during test setup using the project's actual auth endpoints (e.g., `/api/auth/register` and `/api/auth/login`):

- **User A (Owner):** Registers/logs in at the start of the suite; owns created test resources.
- **User B (Secondary User):** Registers/logs in separately to test `403 Forbidden` ownership boundaries against User A's resources.
- **Admin User (if applicable):** Used only if the codebase defines role-gated routes.
- **API Key Auth (if applicable):** Read from test env var (e.g. `process.env.TEST_API_KEY`) or generated via an auth endpoint.

---

## 2. Playwright `APIRequestContext` Pattern (`*.api.spec.ts`)

Run with: `npx playwright test <file> --reporter=list`

```ts
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';
const NON_EXISTENT_ID = '00000000-0000-0000-0000-000000000000';

test.describe('Items API', () => {
  let tokenA = '';
  let tokenB = '';
  let createdId = '';
  const suffix = Date.now();

  test.beforeAll(async ({ request }) => {
    const userA = { email: `bluapi_a_${suffix}@example.com`, password: 'StrongPassword123!' };
    const userB = { email: `bluapi_b_${suffix}@example.com`, password: 'StrongPassword123!' };

    const regA = await request.post(`${BASE_URL}/api/auth/register`, { data: userA });
    expect(regA.status()).toBe(201);
    const loginA = await request.post(`${BASE_URL}/api/auth/login`, { data: userA });
    expect(loginA.status()).toBe(200);
    tokenA = (await loginA.json()).token;

    const regB = await request.post(`${BASE_URL}/api/auth/register`, { data: userB });
    expect(regB.status()).toBe(201);
    const loginB = await request.post(`${BASE_URL}/api/auth/login`, { data: userB });
    expect(loginB.status()).toBe(200);
    tokenB = (await loginB.json()).token;
  });

  test('POST /api/items -> 201 Happy Path', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/items`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { name: `Item ${suffix}`, quantity: 2 },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.id).toBeTruthy();
    createdId = body.id;
  });

  test('POST /api/items -> 400 Validation Error (missing required field)', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/items`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { quantity: -1 },
    });
    expect([400, 422]).toContain(res.status());
  });

  test('POST /api/items -> 401 Unauthorized (missing token)', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/items`, {
      data: { name: 'Unauthorized Item' },
    });
    expect(res.status()).toBe(401);
  });

  test('DELETE /api/items/:id -> 403 Forbidden (non-owner)', async ({ request }) => {
    const res = await request.delete(`${BASE_URL}/api/items/${createdId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(res.status()).toBe(403);
  });

  test('GET /api/items/:id -> 404 Not Found', async ({ request }) => {
    const res = await request.get(`${BASE_URL}/api/items/${NON_EXISTENT_ID}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status()).toBe(404);
  });

  test.afterAll(async ({ request }) => {
    if (createdId && tokenA) {
      await request.delete(`${BASE_URL}/api/items/${createdId}`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
    }
  });
});
```

---

## 3. Vitest Pattern (`*.api.test.ts`)

Run with: `npx vitest run <file> --reporter=verbose`

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, data };
}

describe('Items API', () => {
  let tokenA = '';
  let tokenB = '';
  let itemId = '';
  const suffix = Date.now();

  beforeAll(async () => {
    const credA = { email: `vitest_a_${suffix}@example.com`, password: 'StrongPassword123!' };
    const credB = { email: `vitest_b_${suffix}@example.com`, password: 'StrongPassword123!' };

    await api('/api/auth/register', { method: 'POST', body: JSON.stringify(credA) });
    const loginA = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(credA) });
    tokenA = loginA.data.token;

    await api('/api/auth/register', { method: 'POST', body: JSON.stringify(credB) });
    const loginB = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(credB) });
    tokenB = loginB.data.token;
  });

  it('POST /api/items returns 201 for valid payload', async () => {
    const res = await api('/api/items', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: `Item ${suffix}` }),
    });
    expect(res.status).toBe(201);
    itemId = res.data.id;
  });

  it('POST /api/items returns 401 without token', async () => {
    const res = await api('/api/items', {
      method: 'POST',
      body: JSON.stringify({ name: 'No Auth' }),
    });
    expect(res.status).toBe(401);
  });

  it('PATCH /api/items/:id returns 403 for another user', async () => {
    const res = await api(`/api/items/${itemId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ name: 'Hijacked' }),
    });
    expect(res.status).toBe(403);
  });

  afterAll(async () => {
    if (itemId && tokenA) {
      await api(`/api/items/${itemId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
    }
  });
});
```

---

## 4. Python `pytest` + `httpx` Pattern (`test_api_*.py`)

Run with: `pytest <file> -v`

```python
import os
import time
import httpx
import pytest

BASE_URL = os.getenv("API_BASE_URL", "http://127.0.0.1:8000")
NON_EXISTENT_ID = "00000000-0000-0000-0000-000000000000"


@pytest.fixture(scope="module")
def client():
    with httpx.Client(base_url=BASE_URL, timeout=10.0) as c:
        yield c


@pytest.fixture(scope="module")
def auth_tokens(client: httpx.Client):
    suffix = int(time.time() * 1000)
    user_a = {"email": f"pytest_a_{suffix}@example.com", "password": "StrongPassword123!"}
    user_b = {"email": f"pytest_b_{suffix}@example.com", "password": "StrongPassword123!"}

    assert client.post("/api/auth/register", json=user_a).status_code in (200, 201)
    login_a = client.post("/api/auth/login", json=user_a)
    assert login_a.status_code == 200

    assert client.post("/api/auth/register", json=user_b).status_code in (200, 201)
    login_b = client.post("/api/auth/login", json=user_b)
    assert login_b.status_code == 200

    return {
        "user_a": login_a.json()["access_token"],
        "user_b": login_b.json()["access_token"],
    }


def test_create_item_happy_path(client: httpx.Client, auth_tokens: dict):
    res = client.post(
        "/api/items",
        headers={"Authorization": f"Bearer {auth_tokens['user_a']}"},
        json={"name": "Valid Item", "quantity": 1},
    )
    assert res.status_code == 201
    item_id = res.json()["id"]

    # Ownership 403 check
    res_forbidden = client.delete(
        f"/api/items/{item_id}",
        headers={"Authorization": f"Bearer {auth_tokens['user_b']}"},
    )
    assert res_forbidden.status_code == 403

    # Cleanup
    res_del = client.delete(
        f"/api/items/{item_id}",
        headers={"Authorization": f"Bearer {auth_tokens['user_a']}"},
    )
    assert res_del.status_code in (200, 204)


def test_create_item_validation_error(client: httpx.Client, auth_tokens: dict):
    res = client.post(
        "/api/items",
        headers={"Authorization": f"Bearer {auth_tokens['user_a']}"},
        json={},
    )
    assert res.status_code in (400, 422)


def test_create_item_unauthorized(client: httpx.Client):
    res = client.post("/api/items", json={"name": "No Auth"})
    assert res.status_code == 401


def test_get_item_not_found(client: httpx.Client, auth_tokens: dict):
    res = client.get(
        f"/api/items/{NON_EXISTENT_ID}",
        headers={"Authorization": f"Bearer {auth_tokens['user_a']}"},
    )
    assert res.status_code == 404
```

---

## 5. Negative Scenario Checklist

For every discovered endpoint, adapt the test cases to the actual contract:
- **400 / 422 Validation:** Omit required fields, send wrong types, or violate min/max/enum constraints.
- **401 Unauthorized:** Omit `Authorization` / API key header, send malformed `Bearer invalid.token.here`, or expired token.
- **403 Forbidden:** Authenticate as a valid secondary user without ownership or required role.
- **404 Not Found:** Use a valid-format ID that does not exist (matching UUID vs. integer ID type).
