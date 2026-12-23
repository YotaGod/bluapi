import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:3000';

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

const SENSITIVE_FIELD_RE = /^(?:password|password_hash|passwordhash|passwd|secret|token|access_token|refresh_token|id_token|api_key|apikey|session|cookie)$/i;

function assertJsonContentType(res) {
  const contentType = res.headers.get('content-type') || '';
  assert.ok(contentType.includes('application/json'), `expected JSON content-type, got '${contentType}'`);
}

async function readJson(res, expectedStatus) {
  if (expectedStatus !== undefined) assert.equal(res.status, expectedStatus);
  assertJsonContentType(res);
  return res.json();
}

function assertErrorBody(body) {
  assert.equal(typeof body, 'object');
  assert.ok(body !== null);
  assert.equal(typeof body.error, 'string');
  assert.ok(body.error.length > 0, 'error message must not be empty');
}

function assertNoSensitiveFields(value, path = '$') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoSensitiveFields(item, `${path}[${index}]`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    assert.equal(SENSITIVE_FIELD_RE.test(key), false, `sensitive response field leaked at ${path}.${key}`);
    assertNoSensitiveFields(child, `${path}.${key}`);
  }
}

function assertNoPasswordLeak(value, path = '$') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoPasswordLeak(item, `${path}[${index}]`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    assert.equal(/password/i.test(key), false, `password field leaked at ${path}.${key}`);
    assertNoPasswordLeak(child, `${path}.${key}`);
  }
}

async function setupUser(prefix = 'u') {
  const id = crypto.randomUUID().slice(0, 8);
  const creds = { email: `${prefix}_${id}@example.com`, password: 'StrongPassword123!' };
  const reg = await api('POST', '/api/auth/register', null, creds);
  assert.equal(reg.status, 201);
  const login = await api('POST', '/api/auth/login', null, creds);
  assert.equal(login.status, 200);
  const { token } = await login.json();
  return { creds, token };
}

async function createNote(token, title = `Note ${crypto.randomUUID().slice(0, 8)}`) {
  const res = await api('POST', '/api/notes', token, { title });
  assert.equal(res.status, 201);
  return res.json();
}

test('T-001 EP-001 POST /api/auth/register -> 201 Happy Path', async () => {
  const id = crypto.randomUUID().slice(0, 8);
  const res = await api('POST', '/api/auth/register', null, {
    email: `reg_${id}@example.com`,
    password: 'StrongPassword123!',
  });
  const body = await readJson(res, 201);
  assert.equal(typeof body.id, 'string');
  assert.equal(body.email, `reg_${id}@example.com`);
  assertNoSensitiveFields(body);
});

test('T-002 EP-001 POST /api/auth/register -> 400 Validation Error (short password)', async () => {
  const id = crypto.randomUUID().slice(0, 8);
  const res = await api('POST', '/api/auth/register', null, {
    email: `short_${id}@example.com`,
    password: '123',
  });
  const body = await readJson(res, 400);
  assertErrorBody(body);
});

test('T-003 EP-001 POST /api/auth/register -> 409 Duplicate Email', async () => {
  const { creds } = await setupUser('dup');
  const res = await api('POST', '/api/auth/register', null, creds);
  const body = await readJson(res, 409);
  assertErrorBody(body);
});

test('T-004 EP-002 POST /api/auth/login -> 200 Happy Path', async () => {
  const { creds } = await setupUser('login');
  const res = await api('POST', '/api/auth/login', null, creds);
  const body = await readJson(res, 200);
  assert.equal(typeof body.token, 'string');
  assert.ok(body.token.length > 0);
  assertNoPasswordLeak(body);
});

test('T-005 EP-002 POST /api/auth/login -> 401 Invalid Credentials', async () => {
  const { creds } = await setupUser('badpw');
  const res = await api('POST', '/api/auth/login', null, {
    email: creds.email,
    password: 'WrongPassword!',
  });
  const body = await readJson(res, 401);
  assertErrorBody(body);
});

test('T-006 EP-003 GET /api/notes -> 200 Happy Path (returns own notes)', async () => {
  const userA = await setupUser('geta');
  const note = await createNote(userA.token, 'Owned Note');
  try {
    const res = await api('GET', '/api/notes', userA.token);
    const body = await readJson(res, 200);
    assert.ok(Array.isArray(body.items));
    assertNoSensitiveFields(body);
    assert.ok(body.items.some((n) => n.id === note.id && n.userId === userA.creds.email));
  } finally {
    const del = await api('DELETE', `/api/notes/${note.id}`, userA.token);
    assert.equal(del.status, 204);
    assert.equal(await del.text(), '');
  }
});

test('T-007 EP-003 GET /api/notes -> 401 Unauthenticated', async () => {
  const res = await api('GET', '/api/notes', null);
  const body = await readJson(res, 401);
  assertErrorBody(body);
});

test('T-008 EP-004 POST /api/notes -> 201 Happy Path (binds userId to User A)', async () => {
  const userA = await setupUser('posta');
  const res = await api('POST', '/api/notes', userA.token, { title: 'Created Note' });
  const note = await readJson(res, 201);
  try {
    assert.equal(typeof note.id, 'string');
    assert.equal(note.title, 'Created Note');
    assert.equal(note.userId, userA.creds.email);
    assertNoSensitiveFields(note);
  } finally {
    const del = await api('DELETE', `/api/notes/${note.id}`, userA.token);
    assert.equal(del.status, 204);
    assert.equal(await del.text(), '');
  }
});

test('T-009 EP-004 POST /api/notes -> 400 Validation Error (missing title)', async () => {
  const userA = await setupUser('val');
  const res = await api('POST', '/api/notes', userA.token, {});
  const body = await readJson(res, 400);
  assertErrorBody(body);
});

test('T-010 UI-002 EP-004 POST /api/notes { text } -> 400 Payload Mismatch', async () => {
  const userA = await setupUser('ui2');
  const res = await api('POST', '/api/notes', userA.token, { text: 'wrong-key' });
  const body = await readJson(res, 400);
  assertErrorBody(body);
});

test('T-011 EP-004 POST /api/notes -> 401 Unauthenticated', async () => {
  const res = await api('POST', '/api/notes', null, { title: 'No Auth' });
  const body = await readJson(res, 401);
  assertErrorBody(body);
});

test('T-012 UI-001 POST /api/notes/archive -> 404 Missing Endpoint', async () => {
  const userA = await setupUser('ui1');
  const res = await api('POST', '/api/notes/archive', userA.token, { id: '1' });
  assert.equal(res.status, 404);
  assert.ok((await res.text()).length > 0);
});

test('T-013 UI-003 EP-005 DELETE /api/notes/:id -> 401 Unauthenticated', async () => {
  const userA = await setupUser('ui3');
  const note = await createNote(userA.token);
  try {
    const res = await api('DELETE', `/api/notes/${note.id}`, null);
    const body = await readJson(res, 401);
    assertErrorBody(body);
  } finally {
    const del = await api('DELETE', `/api/notes/${note.id}`, userA.token);
    assert.equal(del.status, 204);
    assert.equal(await del.text(), '');
  }
});

test('T-014 EP-005 DELETE /api/notes/:id (User B) -> 403 IDOR Forbidden', async () => {
  const userA = await setupUser('idora');
  const userB = await setupUser('idorb');
  const note = await createNote(userA.token);
  try {
    const res = await api('DELETE', `/api/notes/${note.id}`, userB.token);
    const body = await readJson(res, 403);
    assertErrorBody(body);
  } finally {
    const del = await api('DELETE', `/api/notes/${note.id}`, userA.token);
    assert.equal(del.status, 204);
    assert.equal(await del.text(), '');
  }
});

test('T-015 EP-005 DELETE /api/notes/999999 (User A) -> 404 Not Found', async () => {
  const userA = await setupUser('nf');
  const res = await api('DELETE', '/api/notes/999999', userA.token);
  const body = await readJson(res, 404);
  assertErrorBody(body);
});

test('T-016 EP-005 DELETE /api/notes/:id (User A) -> 204 Happy Path', async () => {
  const userA = await setupUser('dela');
  const note = await createNote(userA.token);
  const res = await api('DELETE', `/api/notes/${note.id}`, userA.token);
  assert.equal(res.status, 204);
  assert.equal(await res.text(), '');
});

test('T-017 EP-002 Method Mismatch PUT /api/auth/login -> 404 (implicit via Express)', async () => {
  const res = await api('PUT', '/api/auth/login', null, {});
  assert.equal(res.status, 404);
  assert.ok((await res.text()).length > 0);
});

test('T-018 EP-003 GET /api/notes (User B) -> 200 excludes User A notes (ownership isolation)', async () => {
  const userA = await setupUser('isoa');
  const userB = await setupUser('isob');
  const noteA = await createNote(userA.token, 'Private A');
  try {
    const res = await api('GET', '/api/notes', userB.token);
    const body = await readJson(res, 200);
    assert.ok(Array.isArray(body.items));
    assertNoSensitiveFields(body);
    assert.equal(body.items.some((n) => n.id === noteA.id), false);
  } finally {
    const del = await api('DELETE', `/api/notes/${noteA.id}`, userA.token);
    assert.equal(del.status, 204);
    assert.equal(await del.text(), '');
  }
});

test('T-019 EP-004 POST /api/notes -> 400 Validation Error (wrong type for title)', async () => {
  const userA = await setupUser('type');
  const res = await api('POST', '/api/notes', userA.token, { title: 123 });
  const body = await readJson(res, 400);
  assertErrorBody(body);
});

test('T-020 EP-004 POST /api/notes -> 400 Malformed JSON (implicit via Express)', async () => {
  const userA = await setupUser('json');
  const res = await fetch(`${BASE_URL}/api/notes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userA.token}`,
    },
    body: '{bad-json',
  });
  assert.equal(res.status, 400);
  assert.ok((await res.text()).length > 0);
});

test('T-021 EP-001 POST /api/auth/register -> 400 Empty Body', async () => {
  const res = await api('POST', '/api/auth/register', null, {});
  const body = await readJson(res, 400);
  assertErrorBody(body);
});

test('T-022 EP-001 POST /api/auth/register -> 400 Missing Email', async () => {
  const res = await api('POST', '/api/auth/register', null, { password: 'StrongPassword123!' });
  const body = await readJson(res, 400);
  assertErrorBody(body);
});

test('T-023 EP-001 POST /api/auth/register -> 400 Missing Password', async () => {
  const id = crypto.randomUUID().slice(0, 8);
  const res = await api('POST', '/api/auth/register', null, { email: `nopw_${id}@example.com` });
  const body = await readJson(res, 400);
  assertErrorBody(body);
});

test('T-024 EP-004 POST /api/notes -> 400 Wrong Content-Type (text/plain)', async () => {
  const userA = await setupUser('ct');
  const res = await fetch(`${BASE_URL}/api/notes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain',
      Authorization: `Bearer ${userA.token}`,
    },
    body: 'title=plain',
  });
  const body = await readJson(res, 400);
  assertErrorBody(body);
});
