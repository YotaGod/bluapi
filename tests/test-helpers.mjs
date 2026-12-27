import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { redactSecrets, isSensitiveKeyName } from '../skills/bluapi/scripts/redact.mjs';
import {
  normalizeRunnerResults,
  indexRunnerResults,
  extractTestId,
} from '../skills/bluapi/scripts/runner-results.mjs';
import { aggregateReport } from '../skills/bluapi/scripts/aggregate-report.mjs';
import { validateArtifacts } from '../skills/bluapi/scripts/validate-artifacts.mjs';
import { checkTargetSafety } from '../skills/bluapi/scripts/safety-preflight.mjs';
import {
  renderInventory,
  renderReport,
  nextReportInfo,
  computeRegressionDelta,
  generateArtifactsFromConfig,
} from '../skills/bluapi/scripts/render-report.mjs';

test('redactSecrets covers auth schemes, headers, JSON variants, URLs, and standalone token formats', () => {
  const pem = '-----BEGIN PRIVATE KEY-----\nMIIBVQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----';
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
  const input = [
    'Authorization: Bearer bearer_secret_value',
    'Proxy-Authorization: Basic dXNlcjpwYXNz',
    'set-cookie: sid=cookie_secret_value; HttpOnly',
    `refresh_token=refresh_secret_value&id_token=id_secret_value&client_secret=client_secret_value`,
    `{"refresh_token":"json_refresh_secret","id_token":"json_id_secret","client_secret":"json_client_secret","safe":"ok"}`,
    `{"auth.token":"dotted_secret","api key":"spaced_secret"}`,
    `{'refresh_token': 'single_quoted_secret'}`,
    String.raw`{\"client_secret\":\"escaped_json_secret\"}`,
    'postgres://dbuser:dbpass@db.internal:5432/app',
    `token=${jwt}`,
    'aws=AKIAIOSFODNN7EXAMPLE',
    'openai=sk-abcdefghijklmnop1234567890',
    'github=ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    pem,
  ].join('\n');

  const redacted = redactSecrets(input);
  for (const secret of [
    'bearer_secret_value', 'dXNlcjpwYXNz', 'cookie_secret_value', 'refresh_secret_value',
    'id_secret_value', 'client_secret_value', 'json_refresh_secret', 'json_id_secret',
    'json_client_secret', 'dotted_secret', 'spaced_secret', 'single_quoted_secret',
    'escaped_json_secret', 'dbpass', jwt, 'AKIAIOSFODNN7EXAMPLE',
    'sk-abcdefghijklmnop1234567890', 'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    'MIIBVQIBADANBgkqhkiG9w0BAQEFAASC',
  ]) {
    assert.equal(redacted.includes(secret), false, `secret leaked: ${secret}`);
  }
  assert.ok(redacted.includes('"safe":"ok"'), 'non-sensitive JSON fields must be preserved');
  assert.ok(redacted.includes('postgres://***REDACTED***@db.internal:5432/app'));
  assert.equal(isSensitiveKeyName('refresh_token'), true);
  assert.equal(isSensitiveKeyName('auth.token'), true);
  assert.equal(isSensitiveKeyName('api key'), true);
  assert.equal(isSensitiveKeyName('set-cookie'), true);
  assert.equal(isSensitiveKeyName('author'), false);
});

test('normalizeRunnerResults adapts Playwright JSON statuses (skip/fixme/flaky/failed)', () => {
  const payload = {
    suites: [
      {
        title: 'api.spec.ts',
        specs: [
          { title: 'T-101 passes', file: 'api.spec.ts', tests: [{ status: 'expected', results: [{ status: 'passed' }] }] },
          { title: 'T-102 skipped', file: 'api.spec.ts', tests: [{ status: 'skipped', annotations: [{ type: 'skip' }], results: [] }] },
          { title: 'T-103 fixme', file: 'api.spec.ts', tests: [{ status: 'skipped', annotations: [{ type: 'fixme' }], results: [] }] },
          { title: 'T-104 fails', file: 'api.spec.ts', tests: [{ status: 'unexpected', results: [{ status: 'failed', error: { message: 'boom' } }] }] },
        ],
      },
    ],
  };
  const results = normalizeRunnerResults(payload, { framework: 'playwright' });
  const byId = Object.fromEntries(results.map((r) => [r.id, r]));
  assert.equal(byId['T-101'].status, 'PASS');
  assert.equal(byId['T-102'].status, 'SKIP');
  assert.equal(byId['T-102'].skip, true);
  assert.equal(byId['T-103'].status, 'TODO');
  assert.equal(byId['T-103'].todo, true);
  assert.equal(byId['T-104'].status, 'FAIL');
  assert.match(byId['T-104'].message, /boom/);
  assert.equal(results.some((r) => r.kind === 'suite'), false);
});

test('normalizeRunnerResults adapts Jest/Vitest JSON (todo/skip/pass/fail)', () => {
  const payload = {
    testResults: [
      {
        name: 'tests/notes.test.ts',
        assertionResults: [
          { title: 'T-111 passes', status: 'passed' },
          { title: 'T-112 todo', status: 'todo' },
          { title: 'T-113 pending', status: 'pending' },
          { title: 'T-114 fails', status: 'failed', failureMessages: ['expected 200'] },
        ],
      },
    ],
  };
  const results = normalizeRunnerResults(payload, { framework: 'vitest' });
  const byId = Object.fromEntries(results.map((r) => [r.id, r]));
  assert.equal(byId['T-111'].status, 'PASS');
  assert.equal(byId['T-112'].status, 'TODO');
  assert.equal(byId['T-113'].status, 'SKIP');
  assert.equal(byId['T-114'].status, 'FAIL');
});

test('normalizeRunnerResults filters Node suite events and indexRunnerResults separates unmapped and rejects duplicate T-xxx', () => {
  const payload = {
    results: [
      { name: 'T-121 passes', kind: 'suite', status: 'PASS' },
      { name: 'T-121 passes', kind: 'test', status: 'PASS' },
      { name: 'unmapped_probe', kind: 'test', status: 'PASS' },
    ],
  };
  const normalized = normalizeRunnerResults(payload, { framework: 'node' });
  assert.equal(normalized.length, 2);
  const indexed = indexRunnerResults(normalized, { requiredTestIds: ['T-121'] });
  assert.deepEqual(indexed.mapped.map((r) => r.id), ['T-121']);
  assert.deepEqual(indexed.unmapped.map((r) => r.name), ['unmapped_probe']);

  const duplicate = normalizeRunnerResults({
    results: [
      { name: 'T-122 first', kind: 'test', status: 'PASS' },
      { name: 'T-122 duplicate', kind: 'test', status: 'PASS' },
    ],
  }, { framework: 'node' });
  assert.throws(
    () => indexRunnerResults(duplicate, { requiredTestIds: ['T-122'] }),
    (err) => err.code === 'DUPLICATE_TEST_ID' && /T-122/.test(err.message)
  );
});

test('normalizeRunnerResults adapts pytest and PHPUnit JUnit XML (skip/xfail/xpass/incomplete/failure)', () => {
  const xml = `<testsuites>
    <testsuite name="api">
      <testcase classname="tests.api" name="test_T_131_pass"/>
      <testcase classname="tests.api" name="test_T_132_skip"><skipped message="skipped"/></testcase>
      <testcase classname="tests.api" name="test_T_133_xfail"><skipped type="pytest.xfail" message="expected failure"/></testcase>
      <testcase classname="tests.api" name="test_T_134_xpass"><skipped type="pytest.xpass" message="unexpected pass"/></testcase>
      <testcase classname="tests.api" name="test_T_135_incomplete"><skipped type="incomplete" message="incomplete"/></testcase>
      <testcase classname="tests.api" name="test_T_136_fail"><failure message="assert 200 == 500"/></testcase>
    </testsuite>
  </testsuites>`;
  const results = normalizeRunnerResults(xml, { framework: 'pytest' });
  const byId = Object.fromEntries(results.map((r) => [r.id, r]));
  assert.equal(byId['T-131'].status, 'PASS');
  assert.equal(byId['T-132'].status, 'SKIP');
  assert.equal(byId['T-133'].status, 'SKIP');
  assert.equal(byId['T-133'].xfail, true);
  assert.equal(byId['T-134'].status, 'SKIP');
  assert.equal(byId['T-134'].xpass, true);
  assert.equal(byId['T-135'].status, 'TODO');
  assert.equal(byId['T-135'].incomplete, true);
  assert.equal(byId['T-136'].status, 'FAIL');
  for (const id of ['T-132', 'T-133', 'T-134', 'T-135']) {
    assert.notEqual(byId[id].status, 'PASS', `${id} must never be PASS`);
  }
});

test('normalizeRunnerResults adapts go test -json and maps t.Skip to SKIP while dropping parent containers', () => {
  const lines = [
    { Action: 'run', Package: 'example/api', Test: 'TestNotes' },
    { Action: 'run', Package: 'example/api', Test: 'TestNotes/T-141_list' },
    { Action: 'pass', Package: 'example/api', Test: 'TestNotes/T-141_list' },
    { Action: 'run', Package: 'example/api', Test: 'TestNotes/T-142_skip' },
    { Action: 'skip', Package: 'example/api', Test: 'TestNotes/T-142_skip' },
    { Action: 'pass', Package: 'example/api', Test: 'TestNotes' },
  ].map((e) => JSON.stringify(e)).join('\n');
  const results = normalizeRunnerResults(lines, { framework: 'go' });
  const byId = Object.fromEntries(results.map((r) => [r.id, r]));
  assert.equal(results.length, 2);
  assert.equal(byId['T-141'].status, 'PASS');
  assert.equal(byId['T-142'].status, 'SKIP');
  assert.equal(byId['T-142'].skip, true);
});

test('aggregateReport enforces xfail/todo non-PASS, flaky/cleanup non-PASS, and failure/runner precedence', () => {
  const endpoints = [{ id: 'EP-001', testIds: ['T-001', 'T-002'] }];
  const xfail = aggregateReport({
    requiredTestIds: ['T-001', 'T-002', 'T-003'],
    mappedResults: [
      { id: 'T-001', status: 'TODO', todo: true, flags: { todo: true } },
      { id: 'T-002', status: 'SKIP', xfail: true, flags: { xfail: true } },
      { id: 'T-003', status: 'PASS', flags: {} },
    ],
    endpoints: [{ id: 'EP-001', testIds: ['T-001', 'T-002', 'T-003'] }],
  });
  assert.equal(xfail.overallStatus, 'partial');
  assert.notEqual(xfail.overallStatus, 'PASS');
  assert.equal(xfail.requiredSkipped, 2);
  assert.equal(xfail.todoTestIds.has('T-001'), true);
  assert.equal(xfail.xfailTestIds.has('T-002'), true);

  const flaky = aggregateReport({
    requiredTestIds: ['T-001'],
    mappedResults: [{ id: 'T-001', status: 'PASS', flaky: true, flags: { flaky: true } }],
    endpoints: [{ id: 'EP-001', testIds: ['T-001'] }],
  });
  assert.equal(flaky.overallStatus, 'partial');
  assert.equal(flaky.flakyCount, 1);
  assert.equal(flaky.flakyTestIds.has('T-001'), true);

  const cleanup = aggregateReport({
    requiredTestIds: ['T-001'],
    mappedResults: [{ id: 'T-001', status: 'PASS', flags: {} }],
    endpoints: [{ id: 'EP-001', testIds: ['T-001'] }],
    cleanupFailed: true,
  });
  assert.equal(cleanup.overallStatus, 'partial');
  assert.equal(cleanup.cleanupFailed, true);

  const precedence = aggregateReport({
    requiredTestIds: ['T-001'],
    mappedResults: [{ id: 'T-001', status: 'FAIL', flags: {} }],
    endpoints: [{ id: 'EP-001', testIds: ['T-001'] }],
    runnerFailed: true,
    blockerStage: 'Runner Failure',
    cleanupFailed: true,
  });
  assert.equal(precedence.overallStatus, 'BLOCKED');
  assert.equal(precedence.requiredFailed, 0);
  assert.equal(precedence.requiredPassed, 0);
  assert.match(precedence.observedNote, /invalidated: runner failure/);

  const allSkipped = aggregateReport({
    requiredTestIds: ['T-001'],
    mappedResults: [{ id: 'T-001', status: 'SKIP', skip: true, flags: { skip: true } }],
    endpoints,
  });
  assert.equal(allSkipped.overallStatus, 'BLOCKED');
  assert.equal(allSkipped.stage, 'All Tests Skipped');
});

test('validateArtifacts accepts consistent artifacts and reports inventory/report mismatches clearly', () => {
  const inventory = `# API Inventory
## Summary
- **Non-PASS Endpoints:** 0
## Endpoint Index
| ID | Method | Full Path | Auth | Ownership / Role | Status Codes | Test IDs | Test Status | Source |
|---|---|---|---|---|---|---|---|---|
| \`EP-001\` | \`GET\` | \`/x\` | Public | None | \`200\` | \`T-001\` | \`PASS\` | \`src/a.js:1\` |
## OpenAPI / Swagger Contract Diff
- Not present
`;
  const report = `# Report
## Metadata
- **Overall Status:** PASS
## Target Safety Preflight
- **Result:** ALLOWED
## Endpoint & UI Cross-Check Summary
- **Total Endpoints in Scope:** 1
- **Endpoints Tested:** 1 (100%)
- **Fully Verified Endpoints (Contract Coverage):** 1 (100%)
- **UI Mismatch Verification:** 0/0 (0%)
- **Total Test Cases Executed:** 1
- **Required Tests Executed:** 1/1
- **Required Tests Passed:** 1/1
- **Passed:** 1
- **Failed:** 0
- **Skipped (SKIP/TODO):** 0
- **Unmapped Tests Passed:** 0
- **Unmapped Tests Failed:** 0
- **Unmapped Tests Skipped:** 0
- **Flaky Tests (retried):** 0
- **Cleanup Verification:** PASS
## Per-Endpoint Results Matrix
| ID | Method | Path | Auth | Happy | 400/422 | 401 | 403 | 404 | Other | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| \`EP-001\` | \`GET\` | \`/x\` | Public | PASS | N/A | N/A | N/A | N/A | — | \`PASS\` | \`T-001\` |
## UI Blind-Spot Mismatch Results (\`UI-xxx -> T-xxx\`)
## Failure & Error Details
## Flaky Tests
## Regression Delta
## Data Cleanup Status
## Server / Environment Blockers
## Raw Runner Output (Redacted)
`;
  assert.deepEqual(validateArtifacts({
    inventoryText: inventory,
    reportText: report,
    expected: { totalEndpoints: 1, totalRequired: 1, totalUiMismatches: 0 },
  }), []);

  const mismatchedInventory = inventory.replace('| `PASS` |', '| `FAIL` |');
  const errors = validateArtifacts({ inventoryText: mismatchedInventory, reportText: report });
  assert.ok(errors.some((e) => /status mismatch/.test(e)));
  assert.ok(errors.some((e) => /Non-PASS Endpoints/.test(e)));

  const missingSection = validateArtifacts({ inventoryText: inventory, reportText: report.replace('## Regression Delta\n', '') });
  assert.ok(missingSection.some((e) => /Regression Delta/.test(e)));

  const blockedPreflight = validateArtifacts({
    inventoryText: inventory,
    reportText: report.replace('- **Result:** ALLOWED', '- **Result:** BLOCKED public target'),
  });
  assert.ok(blockedPreflight.some((e) => /Preflight is BLOCKED/.test(e)));
});

test('checkTargetSafety defaults to loopback/private and rejects public/production targets without opt-in', () => {
  const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-safety-'));
  try {
    for (const baseUrl of ['http://127.0.0.1:3000', 'http://localhost:8080', 'http://10.1.2.3', 'http://192.168.1.20', 'http://172.16.0.5']) {
      const res = checkTargetSafety({ baseUrl, env: {}, cwd: cleanDir });
      assert.equal(res.allowed, true, `${baseUrl} should be allowed: ${res.reasons.join('; ')}`);
    }

    const publicTarget = checkTargetSafety({ baseUrl: 'https://api.example.com', env: {}, cwd: cleanDir });
    assert.equal(publicTarget.allowed, false);
    assert.match(publicTarget.reasons.join(' '), /requires explicit user opt-in/);

    const remoteOptIn = checkTargetSafety({ baseUrl: 'https://api.example.com', env: {}, cwd: cleanDir, allowRemote: true });
    assert.equal(remoteOptIn.allowed, true);

    const prodEnv = checkTargetSafety({
      baseUrl: 'http://127.0.0.1:3000',
      env: { NODE_ENV: 'production' },
      cwd: cleanDir,
    });
    assert.equal(prodEnv.allowed, false);
    assert.ok(prodEnv.productionIndicators.some((i) => i.startsWith('NODE_ENV=')));

    const prodOptIn = checkTargetSafety({
      baseUrl: 'http://127.0.0.1:3000',
      env: { NODE_ENV: 'production' },
      cwd: cleanDir,
      allowProduction: true,
    });
    assert.equal(prodOptIn.allowed, true);

    const prodDb = checkTargetSafety({
      baseUrl: 'http://127.0.0.1:3000',
      env: { DATABASE_URL: 'postgres://user:pass@db.prod.example.com:5432/app' },
      cwd: cleanDir,
    });
    assert.equal(prodDb.allowed, false);
    assert.ok(prodDb.productionIndicators.some((i) => i.includes('DATABASE_URL')));

    const prodFile = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-env-'));
    try {
      fs.writeFileSync(path.join(prodFile, '.env'), '# comment\nDATABASE_URL="postgres://u:super_secret_pw@localhost:5432/dev"\n');
      const localEnv = checkTargetSafety({ baseUrl: 'http://127.0.0.1:3000', env: {}, cwd: prodFile });
      assert.equal(localEnv.allowed, true);

      fs.writeFileSync(path.join(prodFile, '.env.local'), 'NODE_ENV=production\nDATABASE_URL=postgres://admin:leakcheck_secret@db.prod.example.com:5432/app\n');
      const hiddenProd = checkTargetSafety({ baseUrl: 'http://127.0.0.1:3000', env: {}, cwd: prodFile });
      assert.equal(hiddenProd.allowed, false);
      assert.ok(hiddenProd.productionIndicators.some((i) => i.includes('.env.local: NODE_ENV=production')));
      assert.ok(hiddenProd.productionIndicators.some((i) => i.includes(".env.local: DATABASE_URL points to non-local host 'db.prod.example.com'")));
      assert.equal(hiddenProd.reasons.join(' ').includes('leakcheck_secret'), false, 'DB password must never leak into preflight output');
    } finally {
      fs.rmSync(prodFile, { recursive: true, force: true });
    }

    fs.writeFileSync(path.join(cleanDir, '.env.production'), 'NODE_ENV=production\n');
    const prodFileRes = checkTargetSafety({ baseUrl: 'http://127.0.0.1:3000', env: {}, cwd: cleanDir });
    assert.equal(prodFileRes.allowed, false);
    assert.ok(prodFileRes.productionIndicators.some((i) => i.includes('.env.production')));

    const invalid = checkTargetSafety({ baseUrl: 'not-a-url', env: {}, cwd: cleanDir });
    assert.equal(invalid.allowed, false);
    assert.match(invalid.reasons.join(' '), /invalid base URL/);
  } finally {
    fs.rmSync(cleanDir, { recursive: true, force: true });
  }
});

test('render-report renders consistent inventory and report artifacts accepted by validateArtifacts', () => {
  const endpoints = [
    { id: 'EP-001', method: 'GET', path: '/v1/ping', auth: 'Public', ownership: 'None', codes: '`200`', testIds: ['T-001'], label: '`T-001`', source: '`src/app.js:1`' },
  ];
  const agg = aggregateReport({
    requiredTestIds: ['T-001'],
    mappedResults: [{ id: 'T-001', status: 'PASS', flags: {} }],
    endpoints,
  });
  const inv = renderInventory({
    targetProject: 'demo-app',
    mode: 'full-run',
    invStatus: 'Finalized',
    framework: 'Express.js',
    expectedBaseUrl: '`http://127.0.0.1:3000`',
    startCommand: '`node src/app.js`',
    requiredEnvVars: '`PORT`',
    endpoints,
    includeCrosscheck: true,
    includeTestIds: true,
    epStatuses: agg.epStatuses,
    contractDetails: '## Endpoint Contract Details\n- OK',
  });
  const delta = computeRegressionDelta({
    currentEndpointIds: new Set(['EP-001']),
    currentTestIds: new Set(['T-001']),
  });
  const rep = renderReport({
    runNum: 1,
    targetProject: 'demo-app',
    framework: 'Express.js',
    baseUrl: 'http://127.0.0.1:3000',
    testRunner: 'node --test',
    scriptLocation: '`tests/api/ping.test.mjs`',
    commandExecuted: '`node --test`',
    safetyPreflight: { allowed: true, host: '127.0.0.1', isLocalOrPrivate: true, productionIndicators: [], reasons: [] },
    endpoints,
    requiredTestIds: ['T-001'],
    aggregate: agg,
    matrixRows: '| `EP-001` | `GET` | `/v1/ping` | Public | PASS | N/A | N/A | N/A | N/A | — | `PASS` | `T-001` |',
    uiRows: '',
    failureDetails: '- None',
    flakyDetails: '- None',
    regressionDelta: delta,
    cleanupVerification: 'PASS',
    cleanedRecords: 'None',
    rawRunnerOutput: 'Authorization: Bearer super_secret_token_val',
  });
  assert.equal(rep.includes('super_secret_token_val'), false);
  assert.deepEqual(validateArtifacts({
    inventoryText: inv,
    reportText: rep,
    expected: { totalEndpoints: 1, totalRequired: 1, totalUiMismatches: 0 },
  }), []);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-repdir-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'run test (2).md'), 'old');
    const next = nextReportInfo(tmpDir);
    assert.equal(next.runNum, 3);
    assert.equal(next.previous.file, 'run test (2).md');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('extractTestId supports T-xxx, test_T_xxx, Rust ::test_T_xxx, .NET/Java Namespace.T_xxx, and Go subtests', () => {
  assert.equal(extractTestId('T-001 EP-001 happy'), 'T-001');
  assert.equal(extractTestId('tests.api::test_T_002_skip'), 'T-002');
  assert.equal(extractTestId('tests::test_T_201_unauth'), 'T-201');
  assert.equal(extractTestId('NotesApi.Tests.T_301_Returns401'), 'T-301');
  assert.equal(extractTestId('TestNotes/T-141_list'), 'T-141');
  assert.equal(extractTestId('unmapped_probe'), null);
});

test('normalizeRunnerResults adapts .NET TRX, Rust cargo test (text & JSON), and Ruby RSpec JSON', () => {
  const trx = `<TestRun><Results>
    <UnitTestResult testName="Notes.Tests.T_201_Happy" outcome="Passed" />
    <UnitTestResult testName="Notes.Tests.T_202_Skip" outcome="NotExecuted" />
    <UnitTestResult testName="Notes.Tests.T_203_Inconclusive" outcome="Inconclusive" />
    <UnitTestResult testName="Notes.Tests.T_204_Fail" outcome="Failed"><Output><ErrorInfo><Message>Expected 401</Message></ErrorInfo></Output></UnitTestResult>
  </Results></TestRun>`;
  const trxRes = Object.fromEntries(normalizeRunnerResults(trx).map((r) => [r.id, r]));
  assert.equal(trxRes['T-201'].status, 'PASS');
  assert.equal(trxRes['T-202'].status, 'SKIP');
  assert.equal(trxRes['T-203'].status, 'TODO');
  assert.equal(trxRes['T-204'].status, 'FAIL');
  assert.match(trxRes['T-204'].message, /Expected 401/);

  const cargoText = [
    'running 3 tests',
    'test api::test_T_301_ok ... ok',
    'test api::test_T_302_ignored ... ignored',
    'test api::test_T_303_fail ... FAILED',
    '---- api::test_T_303_fail stdout ----',
    'assertion left == right failed: 200 vs 401',
    'test result: FAILED. 1 passed; 1 failed; 1 ignored',
  ].join('\n');
  const cargoRes = Object.fromEntries(normalizeRunnerResults(cargoText).map((r) => [r.id, r]));
  assert.equal(cargoRes['T-301'].status, 'PASS');
  assert.equal(cargoRes['T-302'].status, 'SKIP');
  assert.equal(cargoRes['T-303'].status, 'FAIL');
  assert.match(cargoRes['T-303'].message, /200 vs 401/);

  const cargoJson = [
    JSON.stringify({ type: 'test', event: 'ok', name: 'tests::test_T_311_ok' }),
    JSON.stringify({ type: 'test', event: 'ignored', name: 'tests::test_T_312_skip' }),
    JSON.stringify({ type: 'test', event: 'failed', name: 'tests::test_T_313_fail', stdout: 'status 500' }),
  ].join('\n');
  const cargoJsonRes = Object.fromEntries(normalizeRunnerResults(cargoJson, { framework: 'cargo' }).map((r) => [r.id, r]));
  assert.equal(cargoJsonRes['T-311'].status, 'PASS');
  assert.equal(cargoJsonRes['T-312'].status, 'SKIP');
  assert.equal(cargoJsonRes['T-313'].status, 'FAIL');

  const rspec = {
    examples: [
      { full_description: 'T-401 GET /notes returns 200', status: 'passed', file_path: 'spec/notes_spec.rb' },
      { full_description: 'T-402 POST /notes pending todo', status: 'pending', pending_message: 'TODO implement rate limit', file_path: 'spec/notes_spec.rb' },
      { full_description: 'T-403 DELETE /notes fails', status: 'failed', exception: { message: 'expected 403 got 200' }, file_path: 'spec/notes_spec.rb' },
    ],
  };
  const rspecRes = Object.fromEntries(normalizeRunnerResults(rspec).map((r) => [r.id, r]));
  assert.equal(rspecRes['T-401'].status, 'PASS');
  assert.equal(rspecRes['T-402'].status, 'TODO');
  assert.equal(rspecRes['T-403'].status, 'FAIL');
});

test('generateArtifactsFromConfig produces validated inventory & numbered report from any runner output and honors safety preflight', () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-gen-'));
  try {
    const trx = `<TestRun><Results>
      <UnitTestResult testName="Notes.Tests.T_001_GetNotes_200" outcome="Passed" />
      <UnitTestResult testName="Notes.Tests.T_002_GetNotes_401" outcome="Passed" />
    </Results></TestRun>`;
    const config = {
      targetProject: 'dotnet-notes',
      framework: 'ASP.NET Core',
      baseUrl: 'http://127.0.0.1:5000',
      cwd: workDir,
      endpoints: [
        { id: 'EP-001', method: 'GET', path: '/api/notes', auth: 'Bearer JWT', ownership: 'Owner', codes: '`200`, `401`', testIds: ['T-001', 'T-002'], happyIds: ['T-001'], unauthIds: ['T-002'], source: '`Program.cs:10`' },
      ],
      testMeta: {
        'T-001': { endpoint: 'GET /api/notes', source: 'Program.cs:10' },
        'T-002': { endpoint: 'GET /api/notes', source: 'Program.cs:10' },
      },
    };
    const outDir = path.join(workDir, 'blu-result', 'bluapi');
    const passRes = generateArtifactsFromConfig(config, { runnerRaw: trx, framework: 'trx', outDir, runnerExitCode: 0 });
    assert.equal(passRes.aggregate.overallStatus, 'PASS');
    assert.ok(fs.existsSync(passRes.inventoryPath));
    assert.ok(fs.existsSync(passRes.reportPath));

    // Remote public URL without allowRemote must trigger Target Safety Preflight -> BLOCKED
    const blockedRes = generateArtifactsFromConfig(
      { ...config, baseUrl: 'https://prod.example.com' },
      { runnerRaw: trx, framework: 'trx', outDir, runnerExitCode: 0 }
    );
    assert.equal(blockedRes.aggregate.overallStatus, 'BLOCKED');
    assert.equal(blockedRes.aggregate.stage, 'Target Safety Preflight');
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

test('normalizeRunnerResults adapts dart test JSON and mcp_server responds to initialize/tools/list', () => {
  const dartJson = [
    JSON.stringify({ type: 'testStart', test: { id: 1, name: 'loading', url: null } }),
    JSON.stringify({ type: 'testDone', testID: 1, result: 'success', skipped: false, hidden: true }),
    JSON.stringify({ type: 'testStart', test: { id: 2, name: 'T-501 GET /api/notes 401', url: 'test/api_test.dart' } }),
    JSON.stringify({ type: 'testDone', testID: 2, result: 'success', skipped: false, hidden: false }),
    JSON.stringify({ type: 'testStart', test: { id: 3, name: 'T-502 POST /api/notes 400', url: 'test/api_test.dart' } }),
    JSON.stringify({ type: 'error', testID: 3, error: 'Expected 400 got 201' }),
    JSON.stringify({ type: 'testDone', testID: 3, result: 'failure', skipped: false, hidden: false }),
    JSON.stringify({ type: 'testStart', test: { id: 4, name: 'T-503 skip', url: 'test/api_test.dart' } }),
    JSON.stringify({ type: 'testDone', testID: 4, result: 'success', skipped: true, hidden: false }),
  ].join('\n');
  const dartRes = Object.fromEntries(normalizeRunnerResults(dartJson, { framework: 'dart' }).map((r) => [r.id, r]));
  assert.equal(dartRes['T-501'].status, 'PASS');
  assert.equal(dartRes['T-502'].status, 'FAIL');
  assert.match(dartRes['T-502'].message, /Expected 400 got 201/);
  assert.equal(dartRes['T-503'].status, 'SKIP');

  const mcpRes = spawnSync(
    process.execPath,
    [path.resolve(import.meta.dirname, '..', 'skills', 'bluapi', 'scripts', 'mcp_server.mjs')],
    {
      input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })}\n${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`,
      encoding: 'utf8',
    }
  );
  assert.equal(mcpRes.status, 0, `mcp_server.mjs failed: ${mcpRes.stderr}`);
  assert.match(mcpRes.stdout, /bluapi-mcp/);
  assert.match(mcpRes.stdout, /bluapi_generate_report/);
});

test('aggregateReport, renderReport, and validateArtifacts enforce Security/Fuzz 5xx and Load/Stress threshold failures', () => {
  const endpoints = [{ id: 'EP-001', method: 'GET', path: '/api/health', auth: 'Public', ownership: 'None', codes: '`200`', testIds: ['T-001'], source: '`app.js:1`' }];
  const mappedResults = [{ id: 'T-001', status: 'PASS', flags: {} }];

  const perfFailAgg = aggregateReport({
    requiredTestIds: ['T-001'],
    mappedResults,
    endpoints,
    performance: { mode: 'load-test', vus: 20, durationSec: 10, totalRequests: 2000, rps: 200, p50Ms: 12, p95Ms: 650, p99Ms: 980, errorRatePct: 0, thresholdsPassed: false },
  });
  assert.equal(perfFailAgg.overallStatus, 'FAIL');
  assert.equal(perfFailAgg.perfThresholdFailed, true);

  const fuzzFailAgg = aggregateReport({
    requiredTestIds: ['T-001'],
    mappedResults,
    endpoints,
    securityFuzz: { securityProbesRun: 12, securityFindings: 'None', fuzzCasesRun: 40, fuzzCrashes500: 2 },
  });
  assert.equal(fuzzFailAgg.overallStatus, 'FAIL');
  assert.equal(fuzzFailAgg.fuzzCrashDetected, true);

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-perf-'));
  try {
    const outDir = path.join(workDir, 'blu-result');
    const trx = `<?xml version="1.0" encoding="utf-8"?><TestRun><Results><UnitTestResult testName="T_001_Health" outcome="Passed" /></Results></TestRun>`;
    const res = generateArtifactsFromConfig({
      targetProject: 'perf-sample',
      framework: 'ASP.NET',
      baseUrl: 'http://127.0.0.1:5000',
      cwd: workDir,
      endpoints,
      performance: { mode: 'stress-test', tool: 'k6', vus: 50, durationSec: 20, totalRequests: 5000, rps: 250, p50Ms: 15, p95Ms: 720, p99Ms: 1100, errorRatePct: 1.5, thresholdsPassed: false },
      securityFuzz: { securityProbesRun: 10, securityFindings: 'None', fuzzCasesRun: 25, fuzzCrashes500: 0 },
    }, { runnerRaw: trx, framework: 'trx', outDir, runnerExitCode: 0 });
    assert.equal(res.aggregate.overallStatus, 'FAIL');
    const inv = fs.readFileSync(res.inventoryPath, 'utf8');
    const rep = fs.readFileSync(res.reportPath, 'utf8');
    assert.deepEqual(validateArtifacts({ inventoryText: inv, reportText: rep }), []);
    assert.match(rep, /## Security & Fuzzing Summary/);
    assert.match(rep, /## Load \/ Stress Performance Metrics/);
    assert.match(rep, /Thresholds Passed:\*\* FAIL/);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

