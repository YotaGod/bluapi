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

test('redactSecrets redacts escaped JSON non-scalars, escaped quotes, and Bearer/Basic quote suffixes', () => {
  const escapedCases = [
    { input: String.raw`{\"tokens\":[\"esc_arr_16\",\"esc_arr_17\"]}`, secrets: ['esc_arr_16', 'esc_arr_17'] },
    { input: String.raw`{\"secret\":{\"k\":\"esc_obj_18\"}}`, secrets: ['esc_obj_18'] },
    { input: String.raw`{\"password\":null}`, secrets: [] },
    { input: String.raw`{\"token\":\"abc\\\"esc_tail_19\"}`, secrets: ['esc_tail_19', 'abc'] },
    { input: String.raw`{\"nested\":\"{\\\"client_secret\\\":\\\"esc_nested_20\\\"}\"}`, secrets: ['esc_nested_20'] },
  ];

  for (const { input, secrets } of escapedCases) {
    const out = redactSecrets(input);
    assert.equal(out.includes('***REDACTED***'), true, `Expected redaction marker for: ${input}`);
    for (const secret of secrets) {
      assert.equal(out.includes(secret), false, `Secret leaked: ${secret}\n${out}`);
    }
  }

  const suffixCases = [
    { input: 'token Bearer abc"bearer_tail_21', secrets: ['bearer_tail_21', 'abc'] },
    { input: "token Bearer abc'bearer_tail_22", secrets: ['bearer_tail_22', 'abc'] },
    { input: 'Basic dXNlcjpwYXNz"basic_tail_23', secrets: ['basic_tail_23', 'dXNlcjpwYXNz'] },
  ];
  for (const { input, secrets } of suffixCases) {
    const out = redactSecrets(input);
    for (const secret of secrets) {
      assert.equal(out.includes(secret), false, `Secret suffix leaked: ${secret}\n${out}`);
    }
  }

  const rawJson = JSON.stringify({ tokens: ['x'], secret: { k: 'y' }, session_id: null });
  const redactedRaw = JSON.parse(redactSecrets(rawJson));
  assert.equal(redactedRaw.tokens, '***REDACTED***');
  assert.equal(redactedRaw.secret, '***REDACTED***');
  assert.equal(redactedRaw.session_id, '***REDACTED***');

  const jsonBearer = JSON.parse(redactSecrets('{"Authorization":"Bearer abc","title":"safe"}'));
  assert.equal(jsonBearer.Authorization, '***REDACTED***');
  assert.equal(jsonBearer.title, 'safe');
});

test('redactSecrets redacts single-quoted JSON and dotted or spaced sensitive keys without false positives', () => {
  const out = redactSecrets(
    "{'token':'sq_tok_24','author':'safe_author_25','nested':{'api key':'sq_key_26'}}"
  );
  assert.equal(out.includes('***REDACTED***'), true);
  for (const secret of ['sq_tok_24', 'sq_key_26']) {
    assert.equal(out.includes(secret), false, `Secret leaked: ${secret}\n${out}`);
  }
  assert.equal(out.includes('safe_author_25'), true);

  const dotted = redactSecrets('{"auth.token":"dot_tok_27","api key":"space_key_28","author":"safe_author_29"}');
  assert.equal(dotted.includes('dot_tok_27'), false);
  assert.equal(dotted.includes('space_key_28'), false);
  assert.equal(dotted.includes('safe_author_29'), true);

  const escapedDotted = redactSecrets(String.raw`{\"auth.token\":\"esc_dot_30\",\"api key\":\"esc_space_31\"}`);
  assert.equal(escapedDotted.includes('esc_dot_30'), false);
  assert.equal(escapedDotted.includes('esc_space_31'), false);
});
