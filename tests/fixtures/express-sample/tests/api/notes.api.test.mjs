import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';
const suffix = Date.now();
const userA = { email: `a_${suffix}@example.com`, password: 'StrongPassword123!' };
const userB = { email: `b_${suffix}@example.com`, password: 'StrongPassword123!' };
let tokenA = '';
let tokenB = '';
let noteId = '';

async function api(method, path, token, body) {
  return fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

test('T-001 EP-001 POST /api/auth/register -> 201 Happy Path (User A & B)', async () => {
  assert.equal((await api('POST', '/api/auth/register', null, userA)).status, 201);
  assert.equal((await api('POST', '/api/auth/register', null, userB)).status, 201);
});

test('T-002 EP-001 POST /api/auth/register -> 400 Validation Error (short password)', async () => {
  const res = await api('POST', '/api/auth/register', null, { email: `short_${suffix}@example.com`, password: '123' });
  assert.equal(res.status, 400);
});

test('T-003 EP-001 POST /api/auth/register -> 409 Duplicate Email', async () => {
  const res = await api('POST', '/api/auth/register', null, userA);
  assert.equal(res.status, 409);
});

test('T-004 EP-002 POST /api/auth/login -> 200 Happy Path (User A & B)', async () => {
  const loginA = await api('POST', '/api/auth/login', null, userA);
  assert.equal(loginA.status, 200);
  tokenA = (await loginA.json()).token;

  const loginB = await api('POST', '/api/auth/login', null, userB);
  assert.equal(loginB.status, 200);
  tokenB = (await loginB.json()).token;
});

test('T-005 EP-002 POST /api/auth/login -> 401 Invalid Credentials', async () => {
  const res = await api('POST', '/api/auth/login', null, { email: userA.email, password: 'WrongPassword!' });
  assert.equal(res.status, 401);
});

test('T-008 EP-004 POST /api/notes -> 201 Happy Path', async () => {
  const res = await api('POST', '/api/notes', tokenA, { title: `Seed ${suffix}` });
  assert.equal(res.status, 201);
  noteId = (await res.json()).id;
});

test('T-006 EP-003 GET /api/notes -> 200 Happy Path (User A)', async () => {
  const res = await api('GET', '/api/notes', tokenA);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.items));
});

test('T-007 EP-003 GET /api/notes -> 401 Unauthenticated', async () => {
  const res = await api('GET', '/api/notes', null);
  assert.equal(res.status, 401);
});

test('T-009 EP-004 POST /api/notes -> 400 Validation Error (missing title)', async () => {
  const res = await api('POST', '/api/notes', tokenA, {});
  assert.equal(res.status, 400);
});

test('T-010 UI-002 EP-004 POST /api/notes { text } -> 400 Payload Mismatch', async () => {
  const res = await api('POST', '/api/notes', tokenA, { text: 'wrong-key' });
  assert.equal(res.status, 400);
});

test('T-011 EP-004 POST /api/notes -> 401 Unauthenticated', async () => {
  const res = await api('POST', '/api/notes', null, { title: 'No Auth' });
  assert.equal(res.status, 401);
});

test('T-012 UI-001 POST /api/notes/archive -> 404 Missing Endpoint', async () => {
  const res = await api('POST', '/api/notes/archive', tokenA, { id: noteId });
  assert.equal(res.status, 404);
});

test('T-013 UI-003 EP-005 DELETE /api/notes/:id -> 401 Unauthenticated', async () => {
  const res = await api('DELETE', `/api/notes/${noteId}`, null);
  assert.equal(res.status, 401);
});

test('T-014 EP-005 DELETE /api/notes/:id (User B) -> 403 IDOR Forbidden', async () => {
  const res = await api('DELETE', `/api/notes/${noteId}`, tokenB);
  assert.equal(res.status, 403);
});

test('T-015 EP-005 DELETE /api/notes/999999 (User A) -> 404 Not Found', async () => {
  const res = await api('DELETE', '/api/notes/999999', tokenA);
  assert.equal(res.status, 404);
});

test('T-016 EP-005 DELETE /api/notes/:id (User A) -> 204 Happy Path', async () => {
  const res = await api('DELETE', `/api/notes/${noteId}`, tokenA);
  assert.equal(res.status, 204);
  noteId = '';
});

test('T-017 Method Mismatch PUT /api/auth/login -> 404 (implicit via Express)', async () => {
  const res = await api('PUT', '/api/auth/login', null, {});
  assert.equal(res.status, 404);
});

after(async () => {
  if (noteId && tokenA) {
    await api('DELETE', `/api/notes/${noteId}`, tokenA);
  }
});
