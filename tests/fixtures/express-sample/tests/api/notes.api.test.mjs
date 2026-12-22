import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';
const suffix = Date.now();
let tokenA = '';
let tokenB = '';
let noteId = '';

async function api(method, path, token, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return res;
}

before(async () => {
  const userA = { email: `a_${suffix}@example.com`, password: 'StrongPassword123!' };
  const userB = { email: `b_${suffix}@example.com`, password: 'StrongPassword123!' };

  assert.equal((await api('POST', '/api/auth/register', null, userA)).status, 201);
  const loginA = await api('POST', '/api/auth/login', null, userA);
  assert.equal(loginA.status, 200);
  tokenA = (await loginA.json()).token;

  assert.equal((await api('POST', '/api/auth/register', null, userB)).status, 201);
  const loginB = await api('POST', '/api/auth/login', null, userB);
  assert.equal(loginB.status, 200);
  tokenB = (await loginB.json()).token;

  const created = await api('POST', '/api/notes', tokenA, { title: `Seed ${suffix}` });
  assert.equal(created.status, 201);
  noteId = (await created.json()).id;
});

test('T-001 POST /api/notes -> 400 Validation Error (missing title)', async () => {
  const res = await api('POST', '/api/notes', tokenA, {});
  assert.equal(res.status, 400);
});

test('T-002 UI-002 POST /api/notes { text } -> 400 Payload Mismatch', async () => {
  const res = await api('POST', '/api/notes', tokenA, { text: 'wrong-key' });
  assert.equal(res.status, 400);
});

test('T-003 UI-001 POST /api/notes/archive -> 404 Missing Endpoint', async () => {
  const res = await api('POST', '/api/notes/archive', tokenA, { id: noteId });
  assert.equal(res.status, 404);
});

test('T-004 UI-003 DELETE /api/notes/:id -> 401 Unauthenticated', async () => {
  const res = await api('DELETE', `/api/notes/${noteId}`, null);
  assert.equal(res.status, 401);
});

test('T-005 EP-005 DELETE /api/notes/:id (User B) -> 403 IDOR Forbidden', async () => {
  const res = await api('DELETE', `/api/notes/${noteId}`, tokenB);
  assert.equal(res.status, 403);
});

test('T-006 EP-005 DELETE /api/notes/999999 (User A) -> 404 Not Found', async () => {
  const res = await api('DELETE', '/api/notes/999999', tokenA);
  assert.equal(res.status, 404);
});

after(async () => {
  if (noteId && tokenA) {
    await api('DELETE', `/api/notes/${noteId}`, tokenA);
  }
});
