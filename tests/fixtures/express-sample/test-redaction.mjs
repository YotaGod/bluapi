import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactSecrets } from './redact.mjs';

test('redactSecrets redacts Bearer (@), Basic, URL creds, query/form, JSON keys/headers, and structured fields', () => {
  const fields = {
    expected: 'Bearer user_a@example.com and https://alice:s3cr3t@api.local/v1?api_key=qk_999&token=qt_888',
    actual: '{"authorization":"Basic dXNlcjpwYXNz","cookie":"sid=c1","set-cookie":"sid=c2","x-api-key":"xk_1","apiKey":"ak_2","secret":"sec_3","access_token":"at_4","refresh_token":"rt_5","password":"pw_6"}',
    blockerError: 'Authorization: Basic dXNlcjpwYXNz\nCookie: s=123\nSet-Cookie: s=456\ntoken=form_tok&password=form_pw',
    rawOutput: 'x-api-key: hdr_key\nGET /cb?access_token=q_at_7&password=q_pw_8\n{"token":"a_123@example.com"}',
  };

  const forbidden = [
    'user_a@example.com', 'alice:s3cr3t', 'qk_999', 'qt_888',
    'dXNlcjpwYXNz', 'sid=c1', 'sid=c2', 'xk_1', 'ak_2', 'sec_3',
    'at_4', 'rt_5', 'pw_6', 's=123', 's=456', 'form_tok', 'form_pw',
    'hdr_key', 'q_at_7', 'q_pw_8', 'a_123@example.com',
  ];

  for (const [field, val] of Object.entries(fields)) {
    const redacted = redactSecrets(val);
    for (const secret of forbidden) {
      assert.equal(redacted.includes(secret), false, `Secret '${secret}' leaked in ${field}: ${redacted}`);
    }
    assert.equal(redacted.includes('***REDACTED***'), true, `Expected ***REDACTED*** in ${field}`);
  }
});
