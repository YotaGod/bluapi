import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactSecrets } from './redact.mjs';

test('redactSecrets redacts headers, nested/escaped JSON, non-string JSON, query/form, and URL creds with @', () => {
  const input = [
    'X-Auth-Token: auth_tok_111',
    'X-CSRF-Token: csrf_hdr_222',
    'Proxy-Authorization: Basic cHJveHk6cGFzcw==',
    'X-API-Key: api_hdr_333',
    'Authorization: Bearer user_a@example.com',
    'https://alice:p@ssw0rd@api.example.com:8443/v1?session=sess_444&key=k_555&secret=sec_666',
    '{"csrf_token":"ct_1","csrfToken":"ct_2","client_secret":"cs_3","api-key":"ak_4","passwd":"pw_5","pin_token":98765}',
    '{"nested":"{\\"client_secret\\":\\"nested_esc_777\\",\\"password\\":\\"esc_pw_888\\"}"}',
    'token=form_tok&passwd=form_pw&api_key=form_ak',
  ].join('\n');

  const out = redactSecrets(input);
  const secrets = [
    'auth_tok_111', 'csrf_hdr_222', 'cHJveHk6cGFzcw==', 'api_hdr_333',
    'user_a@example.com', 'alice:p@ssw0rd', 'p@ssw0rd', 'sess_444', 'k_555',
    'sec_666', 'ct_1', 'ct_2', 'cs_3', 'ak_4', 'pw_5', '98765',
    'nested_esc_777', 'esc_pw_888', 'form_tok', 'form_pw', 'form_ak',
  ];
  for (const s of secrets) {
    assert.equal(out.includes(s), false, `Secret leaked: ${s}\n${out}`);
  }
  assert.equal(out.includes('***REDACTED***'), true);
});

test('redactSecrets does not corrupt normal non-secret text', () => {
  const clean = 'Author: bluapi\nStatus: PASS\n{"title":"Hello world","monkey":"banana","count":42}';
  assert.equal(redactSecrets(clean), clean);
});
