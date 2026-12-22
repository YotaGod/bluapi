import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactSecrets } from './redact.mjs';

test('redactSecrets redacts fixture email bearer tokens, cookies, JSON tokens, and API keys', () => {
  const sample = [
    'Authorization: Bearer a_123@example.com',
    'Cookie: session=abc123; csrf=xyz',
    'Set-Cookie: sid=secret999; Path=/; HttpOnly',
    '{"token":"a_123@example.com","password":"StrongPassword123!"}',
    'x-api-key: my-secret-key',
  ].join('\n');

  const out = redactSecrets(sample);
  assert.equal(out.includes('a_123@example.com'), false);
  assert.equal(out.includes('abc123'), false);
  assert.equal(out.includes('secret999'), false);
  assert.equal(out.includes('StrongPassword123!'), false);
  assert.equal(out.includes('my-secret-key'), false);
  assert.equal(out.includes('Bearer ***REDACTED***'), true);
  assert.equal(out.includes('Cookie: ***REDACTED***'), true);
  assert.equal(out.includes('Set-Cookie: ***REDACTED***'), true);
});
