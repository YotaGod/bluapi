import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.API_BASE_URL || 'http://127.0.0.1:4010';
const REQUEST_TIMEOUT_MS = 5000;

async function reqJson(path, { method = 'POST', token = null, headers = {}, body } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: text ? JSON.parse(text) : null };
}

async function login(email, password) {
  const r = await reqJson('/v1/login', { body: { email, password } });
  assert.equal(r.status, 200);
  assert.equal(typeof r.json?.token, 'string');
  return r.json.token;
}

test('T-001 EP-001 GraphQL myItems -> 200 happy path & owner isolation', async () => {
  const tokenA = await login('usera@example.com', 'StrongPasswordA1!');
  const tokenB = await login('userb@example.com', 'StrongPasswordB1!');
  let createdId = null;
  try {
    const createRes = await reqJson('/graphql', {
      token: tokenA,
      body: { query: 'mutation Create($title: String!) { createItem(title: $title) { id title ownerId } }', variables: { title: 'GQL Owned' } },
    });
    assert.equal(createRes.status, 200);
    createdId = createRes.json?.data?.createItem?.id;
    assert.ok(createdId);

    const listA = await reqJson('/graphql', { token: tokenA, body: { query: 'query { myItems { id title ownerId } }' } });
    assert.equal(listA.status, 200);
    assert.ok(listA.json.data.myItems.some((i) => i.id === createdId));

    const listB = await reqJson('/graphql', { token: tokenB, body: { query: 'query { myItems { id title ownerId } }' } });
    assert.equal(listB.status, 200);
    assert.equal(listB.json.data.myItems.some((i) => i.id === createdId), false);
  } finally {
    if (createdId) {
      const del = await reqJson('/graphql', {
        token: tokenA,
        body: { query: 'mutation Del($id: ID!) { deleteItem(id: $id) }', variables: { id: createdId } },
      });
      assert.equal(del.status, 200);
      assert.equal(del.json?.data?.deleteItem, true);
    }
  }
});

test('T-002 EP-001 GraphQL myItems -> HTTP 200 UNAUTHENTICATED extension without token', async () => {
  const res = await reqJson('/graphql', { body: { query: 'query { myItems { id } }' } });
  assert.equal(res.status, 200);
  assert.equal(res.json?.errors?.[0]?.extensions?.code, 'UNAUTHENTICATED');
});

test('T-003 EP-002 GraphQL createItem -> HTTP 200 BAD_USER_INPUT extension on blank title', async () => {
  const tokenA = await login('usera@example.com', 'StrongPasswordA1!');
  const res = await reqJson('/graphql', {
    token: tokenA,
    body: { query: 'mutation Create($title: String!) { createItem(title: $title) { id } }', variables: { title: '   ' } },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json?.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');
});

test('T-004 EP-003 GraphQL deleteItem -> HTTP 200 FORBIDDEN (IDOR) & cleanup verified', async () => {
  const tokenA = await login('usera@example.com', 'StrongPasswordA1!');
  const tokenB = await login('userb@example.com', 'StrongPasswordB1!');
  const created = await reqJson('/graphql', {
    token: tokenA,
    body: { query: 'mutation Create($title: String!) { createItem(title: $title) { id } }', variables: { title: 'IDOR Target' } },
  });
  const id = created.json.data.createItem.id;
  try {
    const idor = await reqJson('/graphql', {
      token: tokenB,
      body: { query: 'mutation Del($id: ID!) { deleteItem(id: $id) }', variables: { id } },
    });
    assert.equal(idor.status, 200);
    assert.equal(idor.json?.errors?.[0]?.extensions?.code, 'FORBIDDEN');
  } finally {
    const del = await reqJson('/graphql', {
      token: tokenA,
      body: { query: 'mutation Del($id: ID!) { deleteItem(id: $id) }', variables: { id } },
    });
    assert.equal(del.status, 200);
    assert.equal(del.json?.data?.deleteItem, true);
  }
});

test('T-005 EP-004 POST /v1/login -> 200 & 401 invalid credentials', async () => {
  const bad = await reqJson('/v1/login', { body: { email: 'usera@example.com', password: 'wrong' } });
  assert.equal(bad.status, 401);
  assert.equal(typeof bad.json?.error, 'string');
});

test('T-006 EP-005 POST /v1/items -> 201 & 400 validation', async () => {
  const tokenA = await login('usera@example.com', 'StrongPasswordA1!');
  let itemId = null;
  try {
    const bad = await reqJson('/v1/items', {
      token: tokenA,
      headers: { 'x-rate-limit-bucket': 't006-a' },
      body: { title: '' },
    });
    assert.equal(bad.status, 400);

    const ok = await reqJson('/v1/items', {
      token: tokenA,
      headers: { 'x-rate-limit-bucket': 't006-b' },
      body: { title: 'REST Created' },
    });
    assert.equal(ok.status, 201);
    itemId = ok.json?.id;
    assert.ok(itemId);
  } finally {
    if (itemId) {
      const del = await reqJson(`/v1/items/${itemId}`, { method: 'DELETE', token: tokenA });
      assert.equal(del.status, 204);
      assert.equal(del.text, '');
    }
  }
});

test('T-007 EP-005 POST /v1/items -> 429 rate limit enforced', async () => {
  const tokenA = await login('usera@example.com', 'StrongPasswordA1!');
  const createdIds = [];
  let saw429 = false;
  try {
    for (let i = 0; i < 7; i += 1) {
      const r = await reqJson('/v1/items', {
        token: tokenA,
        headers: { 'x-rate-limit-bucket': 'burst-test' },
        body: { title: `Burst ${i}` },
      });
      if (r.status === 201 && r.json?.id) createdIds.push(r.json.id);
      if (r.status === 429) saw429 = true;
    }
    assert.equal(saw429, true);
  } finally {
    for (const id of createdIds) {
      const del = await reqJson(`/v1/items/${id}`, { method: 'DELETE', token: tokenA });
      assert.equal(del.status, 204);
    }
  }
});

test('T-008 EP-006 DELETE /v1/items/:id -> 204 empty body & 404 after cleanup', async () => {
  const tokenA = await login('usera@example.com', 'StrongPasswordA1!');
  const created = await reqJson('/v1/items', {
    token: tokenA,
    headers: { 'x-rate-limit-bucket': 't008' },
    body: { title: 'Delete Target' },
  });
  assert.equal(created.status, 201);
  const id = created.json.id;
  const del = await reqJson(`/v1/items/${id}`, { method: 'DELETE', token: tokenA });
  assert.equal(del.status, 204);
  assert.equal(del.text, '');

  const verify = await reqJson(`/v1/items/${id}`, { method: 'DELETE', token: tokenA });
  assert.equal(verify.status, 404);
});
