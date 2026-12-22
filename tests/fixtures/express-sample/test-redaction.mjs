import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactSecrets } from './redact.mjs';

test('redactSecrets redacts JSON arrays, objects, null, escaped JSON, headers with quotes, X-Session-Id, and URL creds with @', () => {
  const jsonPayload = JSON.stringify({
    tokens: ['arr_tok_1', 'arr_tok_2'],
    secret: { k: 'obj_sec_3', nested: ['inner_4'] },
    session_id: null,
    accessKey: 'ak_5',
    private_key: 'pk_6',
    auth: 'auth_7',
    author: 'bluapi',
    title: 'safe',
  });

  const parsedRedacted = JSON.parse(redactSecrets(jsonPayload));
  assert.equal(parsedRedacted.tokens, '***REDACTED***');
  assert.equal(parsedRedacted.secret, '***REDACTED***');
  assert.equal(parsedRedacted.session_id, '***REDACTED***');
  assert.equal(parsedRedacted.accessKey, '***REDACTED***');
  assert.equal(parsedRedacted.private_key, '***REDACTED***');
  assert.equal(parsedRedacted.auth, '***REDACTED***');
  assert.equal(parsedRedacted.author, 'bluapi');
  assert.equal(parsedRedacted.title, 'safe');

  const rawText = [
    'X-Token: abc"def_sec_8',
    'X-Session-Id: sess_hdr_9',
    'X-CSRF-Token: csrf_hdr_10',
    'Proxy-Authorization: Basic cHJveHk6cGFzcw==',
    'Authorization: Bearer user_a@example.com',
    'https://alice:p@ssw0rd@api.example.com:8443/v1?session=qs_11&key=qk_12&access_key=qak_13&author=ok_author',
    '{"nested":"{\\"client_secret\\":\\"nested_esc_14\\",\\"password\\":\\"esc_pw_15\\"}"}',
  ].join('\n');

  const out = redactSecrets(rawText);
  const secrets = [
    'abc"def_sec_8', 'def_sec_8', 'sess_hdr_9', 'csrf_hdr_10',
    'cHJveHk6cGFzcw==', 'user_a@example.com', 'p@ssw0rd',
    'qs_11', 'qk_12', 'qak_13', 'nested_esc_14', 'esc_pw_15',
  ];
  for (const s of secrets) {
    assert.equal(out.includes(s), false, `Secret leaked: ${s}\n${out}`);
  }
  assert.equal(out.includes('author=ok_author'), true, 'author query param should not be false-positived');
});

test('redactSecrets does not corrupt normal non-secret text', () => {
  const clean = 'Author: bluapi\nStatus: PASS\n{"author":"bluapi","title":"Hello world","monkey":"banana","count":42}';
  assert.equal(redactSecrets(clean), clean);
});
