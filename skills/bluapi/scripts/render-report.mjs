import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { redactSecrets } from './redact.mjs';
import { normalizeRunnerResults, indexRunnerResults } from './runner-results.mjs';
import { aggregateReport, blockerReason } from './aggregate-report.mjs';
import { checkTargetSafety } from './safety-preflight.mjs';
import { validateArtifacts } from './validate-artifacts.mjs';

export function formatTimestamp(d = new Date()) {
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function pct(n, total) {
  if (!total) return '0%';
  return `${Math.round((n / total) * 100)}%`;
}

export function safeFence(raw) {
  const clean = redactSecrets(raw ?? '');
  const runs = clean.match(/`+/g) || [];
  const maxRun = runs.reduce((m, r) => Math.max(m, r.length), 0);
  const fence = '`'.repeat(Math.max(3, maxRun + 1));
  return `${fence}text\n${clean}\n${fence}`;
}

export function safeInline(raw) {
  return redactSecrets(raw ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, "'")
    .replace(/#/g, '\\#')
    .replace(/\|/g, '\\|');
}

export function listExistingReports(reportDir) {
  if (!fs.existsSync(reportDir)) return [];
  return fs.readdirSync(reportDir)
    .map((f) => ({ f, m: f.match(/^run test \((\d+)\)\.md$/) }))
    .filter((x) => x.m)
    .map((x) => ({ file: x.f, num: Number(x.m[1]) }))
    .sort((a, b) => a.num - b.num);
}

export function nextReportInfo(reportDir) {
  const existing = listExistingReports(reportDir);
  const previous = existing.length ? existing[existing.length - 1] : null;
  const runNum = (previous ? previous.num : 0) + 1;
  return {
    runNum,
    previous,
    reportPath: path.join(reportDir, `run test (${runNum}).md`),
  };
}

export function parseReportForDelta(text) {
  const failures = new Set();
  for (const m of String(text ?? '').matchAll(/^### (T-\d{3})\s*$/gm)) failures.add(m[1]);
  const unmapped = new Set();
  for (const m of String(text ?? '').matchAll(/^### Unmapped Test: `(.+)`\s*$/gm)) unmapped.add(m[1]);
  const endpoints = new Set();
  const tests = new Set();
  const matrix = String(text ?? '').match(/## Per-Endpoint Results Matrix\s*([\s\S]*?)(?:\n## |$)/);
  if (matrix) {
    for (const line of matrix[1].split(/\r?\n/)) {
      const ep = line.match(/^\| `(EP-\d+)` \|/);
      if (ep) endpoints.add(ep[1]);
      for (const t of line.matchAll(/T-\d{3}/g)) tests.add(t[0]);
    }
  }
  return { failures, unmapped, endpoints, tests };
}

function diffSet(current, previous) {
  return Array.from(current).filter((x) => !previous.has(x)).sort();
}

export function formatDeltaList(items) {
  return items.length ? items.map((x) => `\`${safeInline(x)}\``).join(', ') : 'None';
}

export function computeRegressionDelta({
  previousReportText = null,
  previousRunNum = null,
  currentFailureIds = new Set(),
  currentEndpointIds = new Set(),
  currentTestIds = new Set(),
  currentUnmappedNames = new Set(),
} = {}) {
  if (!previousReportText) {
    return {
      baseline: 'none (first report)',
      newFailures: Array.from(currentFailureIds).sort(),
      fixedFailures: [],
      newEndpoints: [],
      removedEndpoints: [],
      newTests: [],
      removedTests: [],
      newUnmapped: [],
    };
  }
  const previousDelta = parseReportForDelta(previousReportText);
  return {
    baseline: `run #${previousRunNum}`,
    newFailures: diffSet(currentFailureIds, previousDelta.failures),
    fixedFailures: diffSet(previousDelta.failures, currentFailureIds),
    newEndpoints: diffSet(currentEndpointIds, previousDelta.endpoints),
    removedEndpoints: diffSet(previousDelta.endpoints, currentEndpointIds),
    newTests: diffSet(currentTestIds, previousDelta.tests),
    removedTests: diffSet(previousDelta.tests, currentTestIds),
    newUnmapped: diffSet(currentUnmappedNames, previousDelta.unmapped),
  };
}

export function formatTestOutcomeLabel(tid, { overallStatus, aggregate }) {
  if (overallStatus === 'BLOCKED') return 'BLOCKED';
  const s = aggregate.testResults.get(tid);
  if (!s) return 'unverified';
  if (s === 'TODO') return 'SKIP (TODO)';
  if (s === 'SKIP') {
    if (aggregate.xfailTestIds.has(tid)) return 'SKIP (xfail)';
    if (aggregate.xpassTestIds.has(tid)) return 'SKIP (xpass)';
    if (aggregate.incompleteTestIds.has(tid)) return 'SKIP (incomplete)';
    if (aggregate.skipTestIds.has(tid)) return 'SKIP (explicit)';
    return 'SKIP';
  }
  return s;
}

export function buildFailureDetailsSection({
  failureEntries = [],
  aggregate,
} = {}) {
  const detailParts = failureEntries.map((f) => [
    `### ${safeInline(f.tid)}`,
    `- **Endpoint:** \`${safeInline(f.endpoint)}\``,
    '- **Expected:**',
    safeFence(f.expected),
    '- **Actual:**',
    safeFence(f.actual),
    `- **Source Reference:** \`${safeInline(f.source)}\``,
    '- **Raw Output (Redacted):**',
    safeFence(f.message),
  ].join('\n'));

  for (const u of aggregate.unmappedTests || []) {
    const lines = [
      `### Unmapped Test: \`${safeInline(u.name)}\``,
      `- **Status:** ${u.status} (not mapped to any \`T-xxx\` / \`EP-xxx\`; prevents \`PASS\`)`,
    ];
    if (u.status === 'FAIL') {
      lines.push(
        '- **Expected:**',
        safeFence(u.expected ?? 'N/A'),
        '- **Actual:**',
        safeFence(u.actual ?? 'N/A'),
        '- **Raw Output (Redacted):**',
        safeFence(u.message || 'Unmapped test failed'),
      );
    }
    detailParts.push(lines.join('\n'));
  }

  for (const mid of aggregate.missingRequiredIds || []) {
    const label = aggregate.todoTestIds.has(mid)
      ? 'SKIP (TODO; not executed; prevents PASS)'
      : aggregate.incompleteTestIds.has(mid)
        ? 'SKIP (incomplete; not executed; prevents PASS)'
        : aggregate.xfailTestIds.has(mid)
          ? 'SKIP (xfail; expected failure not accepted as PASS; prevents PASS)'
          : aggregate.xpassTestIds.has(mid)
            ? 'SKIP (xpass; not accepted as PASS; prevents PASS)'
            : aggregate.skipTestIds.has(mid)
              ? 'SKIP (explicit skip; not executed; prevents PASS)'
              : 'unverified (missing from runner output; prevents PASS)';
    detailParts.push(`### Missing / Non-Executed Required Test: \`${mid}\`\n- **Status:** ${label}`);
  }

  return detailParts.length === 0 ? '- None' : detailParts.join('\n\n');
}

export function buildFlakyDetailsSection({ aggregate, mappedById } = {}) {
  const flakyParts = [];
  for (const tid of aggregate.flakyTestIds || []) {
    const entry = mappedById?.get(tid);
    flakyParts.push([
      `### ${safeInline(tid)}`,
      `- **Status:** ${aggregate.testResults.get(tid)} (flaky: transport/timeout retry observed; retried run never converts a FAIL to PASS silently; prevents Overall PASS)`,
      '- **Retry Details:**',
      safeFence(entry?.message || 'Flaky retry recorded'),
    ].join('\n'));
  }
  for (const u of (aggregate.unmappedTests || []).filter((item) => item.flags?.flaky)) {
    flakyParts.push([
      `### Unmapped Flaky Test: \`${safeInline(u.name)}\``,
      `- **Status:** ${u.status} (flaky retry observed; prevents Overall PASS)`,
    ].join('\n'));
  }
  return flakyParts.length === 0 ? '- None' : flakyParts.join('\n\n');
}

export function renderInventory({
  targetProject,
  mode,
  invStatus,
  scope = 'Full Backend',
  framework,
  expectedBaseUrl,
  startCommand,
  requiredEnvVars,
  discoveryTimestamp = formatTimestamp(),
  codebaseMapUsed = '`manual scan`',
  endpoints = [],
  publicCount,
  protectedCount,
  uiMismatches = [],
  includeCrosscheck = false,
  includeTestIds = false,
  epStatuses = {},
  contractDetails = '',
  openApiDiffSection = '## OpenAPI / Swagger Contract Diff\n- Not present (no OpenAPI/Swagger spec found).',
  graphqlSection = '',
  removedSection = '## Removed / Moved Endpoints\n- None',
} = {}) {
  const rows = endpoints.map((ep) => {
    const tids = includeTestIds ? (ep.label || ep.testIds.map((t) => `\`${t}\``).join(', ')) : '—';
    const st = epStatuses?.[ep.id] || 'unverified';
    return `| \`${ep.id}\` | \`${ep.method}\` | \`${ep.path}\` | ${ep.auth} | ${ep.ownership} | ${ep.codes} | ${tids} | \`${st}\` | ${ep.source} |`;
  }).join('\n');

  const computedPublic = publicCount ?? endpoints.filter((e) => /^public$/i.test(String(e.auth))).length;
  const computedProtected = protectedCount ?? (endpoints.length - computedPublic);
  const nonPassEndpoints = endpoints.filter((ep) => (epStatuses?.[ep.id] || 'unverified') !== 'PASS').length;
  const staticUnverified = (String(contractDetails).match(/\bunverified\b/gi) || []).length;

  const crosscheckSec = includeCrosscheck
    ? `\n## Frontend API Call Cross-Check (UI Blind Spots)\n\n| Mismatch ID | Type | Severity | Confidence | Frontend Call Site | Backend Target | Mapped Test ID | Details |\n|---|---|---|---|---|---|---|---|\n` +
      (uiMismatches.length
        ? uiMismatches.map((u) => `| \`${u.id}\` | \`${u.type}\` | \`${u.severity}\` | \`${u.confidence}\` | ${u.callSite} | ${u.target} | ${includeTestIds ? `\`${u.testId}\`` : '—'} | ${u.details} |`).join('\n')
        : '| None | — | — | — | — | — | — | No static frontend-to-backend mismatches found |') +
      '\n'
    : '';

  const gqlBlock = graphqlSection ? `\n${graphqlSection.trim()}\n` : '';

  return `# API Inventory

## Runtime Context (Static — Not Executed)
- **Target Project:** \`${targetProject}\`
- **Execution Mode:** \`${mode}\`
- **Inventory Status:** \`${invStatus}\`
- **Scope:** ${scope}
- **Framework:** ${framework}
- **Expected Base URL / Port:** ${expectedBaseUrl}
- **Start Command:** ${startCommand}
- **Required Environment Variables:** ${requiredEnvVars}
- **Discovery Timestamp:** ${discoveryTimestamp}
- **Codebase Map Used:** ${codebaseMapUsed}

## Summary
- **Total Endpoints Discovered:** ${endpoints.length}
- **Public Endpoints:** ${computedPublic}
- **Protected Endpoints:** ${computedProtected}
- **UI Blind-Spot Mismatches Found:** ${includeCrosscheck ? uiMismatches.length : 0}
- **Unverified Static Contract Items:** ${staticUnverified}
- **Non-PASS Endpoints:** ${nonPassEndpoints}

## Endpoint Index

| ID | Method | Full Path | Auth | Ownership / Role | Status Codes | Test IDs | Test Status | Source |
|---|---|---|---|---|---|---|---|---|
${rows}
${crosscheckSec}
${contractDetails.trim()}

${openApiDiffSection.trim()}
${gqlBlock}
${removedSection.trim()}
`;
}

export function renderReport({
  runNum,
  timestamp = formatTimestamp(),
  targetProject,
  scope = 'Full Backend',
  framework,
  baseUrl,
  testRunner,
  newDependencies = 'None',
  scriptLocation,
  commandExecuted,
  safetyPreflight,
  endpoints = [],
  requiredTestIds = [],
  uiMismatches = [],
  aggregate,
  matrixRows,
  uiRows,
  failureDetails,
  flakyDetails,
  regressionDelta,
  openApiDiffSummary = 'Not present',
  graphqlSummary = 'Not present',
  securityFuzz = null,
  performance = null,
  cleanupVerification,
  cleanedRecords,
  uncleanedRecords = 'None',
  blockerStage = aggregate?.stage || 'None',
  blockerError = 'None',
  rawRunnerOutput = '',
} = {}) {
  const preflightIndicators = safetyPreflight?.productionIndicators?.length
    ? safetyPreflight.productionIndicators.join('; ')
    : 'None';
  const preflightReasons = safetyPreflight?.reasons?.length
    ? safetyPreflight.reasons.join('; ')
    : 'None';

  return `# bluapi Test Run Report — Run #${runNum}

## Metadata
- **Run Number:** ${runNum}
- **Timestamp:** ${timestamp}
- **Target Project:** ${targetProject}
- **Execution Mode:** full-run
- **Scope:** ${scope}
- **Framework Detected:** ${framework}
- **Base URL:** ${baseUrl}
- **Test Runner:** ${testRunner}
- **New Test Dependencies Added:** ${newDependencies}
- **Test Script Location:** ${scriptLocation}
- **Command Executed:** ${commandExecuted}
- **Overall Status:** ${aggregate.overallStatus}

## Target Safety Preflight
- **Base URL:** ${baseUrl}
- **Host:** ${safetyPreflight?.host || 'n/a'}
- **Classification:** ${safetyPreflight?.isLocalOrPrivate ? 'loopback/private (allowed by default)' : 'public/non-local'}
- **Production Indicators:** ${preflightIndicators}
- **Result:** ${safetyPreflight?.allowed ? 'ALLOWED' : 'BLOCKED'}
- **Reasons:** ${preflightReasons}

## Endpoint & UI Cross-Check Summary
- **Total Endpoints in Scope:** ${endpoints.length}
- **Endpoints Tested:** ${aggregate.endpointsTested} (${pct(aggregate.endpointsTested, endpoints.length)})
- **Fully Verified Endpoints (Contract Coverage):** ${aggregate.fullyVerified} (${pct(aggregate.fullyVerified, endpoints.length)})
- **UI Mismatch Verification:** ${aggregate.uiVerifiedCount}/${uiMismatches.length} (${uiMismatches.length ? pct(aggregate.uiVerifiedCount, uiMismatches.length) : '0%'})
- **UI Blind-Spot Mismatches Detected:** ${uiMismatches.length}
- **Total Test Cases Executed:** ${aggregate.executedCount}
- **Required Tests Executed:** ${aggregate.requiredExecuted}/${requiredTestIds.length}
- **Required Tests Passed:** ${aggregate.requiredPassed}/${requiredTestIds.length}
- **Passed:** ${aggregate.requiredPassed}
- **Failed:** ${aggregate.requiredFailed}
- **Skipped (SKIP/TODO):** ${aggregate.skippedCount}
- **Unmapped Tests Passed:** ${aggregate.unmappedPassed}
- **Unmapped Tests Failed:** ${aggregate.unmappedFailed}
- **Unmapped Tests Skipped:** ${aggregate.unmappedSkipped}
- **Flaky Tests (retried):** ${aggregate.flakyCount}
- **Observed (not accepted):** ${aggregate.observedNote}

## Per-Endpoint Results Matrix

| ID | Method | Path | Auth | Happy | 400/422 | 401 | 403 | 404 | Other | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
${matrixRows}

## UI Blind-Spot Mismatch Results (\`UI-xxx -> T-xxx\`)

| Mismatch ID | Mapped Test ID | Frontend Call Site | Expected Risk | Direct API Test Outcome |
|---|---|---|---|---|
${uiRows || '| None | — | — | — | — |'}

## Failure & Error Details

${failureDetails}

## Flaky Tests

${flakyDetails}

## Regression Delta
- **Baseline:** ${regressionDelta.baseline}
- **New Failures:** ${formatDeltaList(regressionDelta.newFailures)}
- **Fixed Failures:** ${formatDeltaList(regressionDelta.fixedFailures)}
- **New Endpoints:** ${formatDeltaList(regressionDelta.newEndpoints)}
- **Removed Endpoints:** ${formatDeltaList(regressionDelta.removedEndpoints)}
- **New Tests:** ${formatDeltaList(regressionDelta.newTests)}
- **Removed Tests:** ${formatDeltaList(regressionDelta.removedTests)}
- **New Unmapped Tests:** ${formatDeltaList(regressionDelta.newUnmapped)}

## OpenAPI / GraphQL Contract Verification (when applicable)
- **OpenAPI / Swagger Diff:** ${openApiDiffSummary}
- **GraphQL Operations:** ${graphqlSummary}
${securityFuzz ? `
## Security & Fuzzing Summary (when applicable)
- **Security Probes Executed:** ${securityFuzz.securityProbesRun ?? 0}
- **Security Findings:** ${securityFuzz.securityFindings ?? 'None'}
- **Fuzz Cases Executed:** ${securityFuzz.fuzzCasesRun ?? 0}
- **Unhandled 5xx / Crashes Detected:** ${securityFuzz.fuzzCrashes500 ?? 0}
` : ''}${performance ? `
## Load / Stress Performance Metrics (when applicable)
- **Performance Mode:** ${performance.mode || 'load-test'}
- **Tool / Runner:** ${performance.tool || 'built-in worker pool'}
- **Virtual Users / Concurrency:** ${performance.vus ?? 'N/A'}
- **Duration (s):** ${performance.durationSec ?? 'N/A'}
- **Total Requests / RPS:** ${performance.totalRequests ?? 0} | ${performance.rps ?? 0} req/s
- **Latency (p50 / p95 / p99 ms):** ${performance.p50Ms ?? 'N/A'} / ${performance.p95Ms ?? 'N/A'} / ${performance.p99Ms ?? 'N/A'}
- **Error Rate (%):** ${performance.errorRatePct ?? 0}%
- **Thresholds Passed:** ${performance.thresholdsPassed === false ? 'FAIL' : 'PASS'}
` : ''}
## Data Cleanup Status
- **Cleanup Verification:** ${cleanupVerification}
- **Cleaned Records:** ${cleanedRecords}
- **Uncleaned Records (if any):** ${uncleanedRecords}

## Server / Environment Blockers (When Status is BLOCKED)
- **Stage:** ${blockerStage}
- **Error Observed:**
${safeFence(blockerError)}

## Raw Runner Output (Redacted)
${safeFence(rawRunnerOutput)}
`;
}

export function generateArtifactsFromConfig(config, {
  runnerRaw = '',
  framework = 'auto',
  outDir = 'blu-result/bluapi',
  runnerExitCode = 0,
  runnerError = null,
} = {}) {
  const mode = config.mode || 'full-run';
  const endpoints = config.endpoints || [];
  const uiMismatches = config.uiMismatches || [];
  const testMeta = config.testMeta || {};
  const requiredTestIds = Array.from(new Set([
    ...endpoints.flatMap((e) => e.testIds || []),
    ...uiMismatches.map((u) => u.testId).filter(Boolean),
  ]));

  fs.mkdirSync(outDir, { recursive: true });
  const inventoryPath = path.join(outDir, 'api-inventory.md');

  if (mode !== 'full-run') {
    const invStatus = mode === 'discovery-only' ? 'Draft' : 'Cross-Checked';
    const invText = renderInventory({
      targetProject: config.targetProject || '.',
      mode,
      invStatus,
      scope: config.scope || 'Full Backend',
      framework: config.framework || framework,
      expectedBaseUrl: config.expectedBaseUrl || config.baseUrl || '`http://127.0.0.1:8000`',
      startCommand: config.startCommand || '`unverified`',
      requiredEnvVars: config.requiredEnvVars || 'None',
      codebaseMapUsed: config.codebaseMapUsed || '`manual scan`',
      endpoints,
      uiMismatches,
      includeCrosscheck: mode !== 'discovery-only',
      includeTestIds: mode === 'generate-only',
      contractDetails: config.contractDetails || '## Endpoint Contract Details\n- See config/source citations.',
      openApiDiffSection: config.openApiDiffSection,
      graphqlSection: config.graphqlSection,
      removedSection: config.removedSection,
    });
    fs.writeFileSync(inventoryPath, invText, 'utf-8');
    return { mode, inventoryPath, reportPath: null, aggregate: null };
  }

  const baseUrl = config.baseUrl || 'http://127.0.0.1:8000';
  const safetyPreflight = checkTargetSafety({
    baseUrl,
    cwd: config.cwd || process.cwd(),
    allowRemote: Boolean(config.allowRemote),
    allowProduction: Boolean(config.allowProduction),
  });

  let runnerFailed = Boolean(runnerError);
  let blockerStage = runnerError ? 'Runner Failure' : 'None';
  let blockerError = runnerError ? String(runnerError) : 'None';
  let indexed = { mapped: [], unmapped: [] };

  if (!safetyPreflight.allowed) {
    runnerFailed = true;
    blockerStage = 'Target Safety Preflight';
    blockerError = safetyPreflight.reasons.join('; ');
  } else if (!runnerFailed) {
    try {
      const normalized = normalizeRunnerResults(runnerRaw, { framework: framework || config.runnerFramework || 'auto' });
      if (normalized.length === 0) {
        runnerFailed = true;
        blockerStage = 'No Tests Collected';
        blockerError = 'Runner output contained 0 tests';
      } else {
        indexed = indexRunnerResults(normalized, { requiredTestIds });
        if (runnerExitCode !== 0 && !indexed.mapped.some((r) => r.status === 'FAIL') && !indexed.unmapped.some((r) => r.status === 'FAIL')) {
          runnerFailed = true;
          blockerStage = 'Runner Failure';
          blockerError = `Runner exited with status ${runnerExitCode} without test failures`;
        }
      }
    } catch (err) {
      runnerFailed = true;
      blockerStage = 'Runner Failure';
      blockerError = err?.message || String(err);
    }
  }

  const aggregate = aggregateReport({
    requiredTestIds,
    mappedResults: indexed.mapped,
    unmappedResults: indexed.unmapped,
    endpoints,
    uiMismatches,
    runnerFailed,
    blockerStage,
    cleanupFailed: config.cleanupVerification === 'FAIL',
    performance: config.performance || null,
    securityFuzz: config.securityFuzz || null,
  });

  if (!runnerFailed && aggregate.blocked) {
    blockerError = blockerReason(aggregate.stage);
  }

  const invText = renderInventory({
    targetProject: config.targetProject || '.',
    mode: 'full-run',
    invStatus: 'Finalized',
    scope: config.scope || 'Full Backend',
    framework: config.framework || framework,
    expectedBaseUrl: config.expectedBaseUrl || `\`${baseUrl}\``,
    startCommand: config.startCommand || '`unverified`',
    requiredEnvVars: config.requiredEnvVars || 'None',
    codebaseMapUsed: config.codebaseMapUsed || '`manual scan`',
    endpoints,
    uiMismatches,
    includeCrosscheck: true,
    includeTestIds: true,
    epStatuses: aggregate.epStatuses,
    contractDetails: config.contractDetails || '## Endpoint Contract Details\n- Verified against source.',
    openApiDiffSection: config.openApiDiffSection,
    graphqlSection: config.graphqlSection,
    removedSection: config.removedSection,
  });
  fs.writeFileSync(inventoryPath, invText, 'utf-8');

  const reportDir = path.join(outDir, 'reports');
  fs.mkdirSync(reportDir, { recursive: true });
  const { runNum, previous, reportPath } = nextReportInfo(reportDir);
  const previousReportText = previous ? fs.readFileSync(path.join(reportDir, previous.file), 'utf-8') : null;

  const mappedById = new Map(indexed.mapped.map((r) => [r.id, r]));
  const failureEntries = [];
  for (const [tid, st] of aggregate.testResults) {
    if (st !== 'FAIL') continue;
    const entry = mappedById.get(tid);
    const meta = testMeta[tid] || {};
    failureEntries.push({
      tid,
      endpoint: meta.endpoint || 'See test matrix',
      expected: entry?.expected ?? 'See runner output',
      actual: entry?.actual ?? 'See runner output',
      source: meta.source || 'unverified',
      message: entry?.message || 'Test failed',
    });
  }

  const delta = computeRegressionDelta({
    previousReportText,
    previousRunNum: previous?.num ?? null,
    currentFailureIds: new Set(failureEntries.map((f) => f.tid)),
    currentEndpointIds: new Set(endpoints.map((e) => e.id)),
    currentTestIds: new Set(requiredTestIds),
    currentUnmappedNames: new Set(aggregate.unmappedTests.map((u) => safeInline(u.name))),
  });

  const labelFor = (tid) => formatTestOutcomeLabel(tid, { overallStatus: aggregate.overallStatus, aggregate });
  const cell = (ids, fallback = 'N/A') => (ids && ids.length ? ids.map(labelFor).join('/') : fallback);

  const matrixRows = endpoints.map((ep) => {
    const st = aggregate.epStatuses[ep.id] || 'unverified';
    const notes = ep.label || (ep.testIds || []).map((t) => `\`${t}\``).join(', ');
    const happy = ep.happyIds ? cell(ep.happyIds) : cell(ep.testIds);
    const badReq = cell(ep.badRequestIds);
    const unauth = cell(ep.unauthIds);
    const forbidden = cell(ep.forbiddenIds);
    const notFound = cell(ep.notFoundIds);
    const other = ep.otherLabel || '—';
    return `| \`${ep.id}\` | \`${ep.method}\` | \`${ep.path}\` | ${ep.auth} | ${happy} | ${badReq} | ${unauth} | ${forbidden} | ${notFound} | ${other} | \`${st}\` | ${notes} |`;
  }).join('\n');

  const uiRows = uiMismatches.map((u) => {
    const outcome = labelFor(u.testId);
    return `| \`${u.id}\` | \`${u.testId}\` | ${u.callSite} | \`${u.risk}\` | ${outcome === 'PASS' ? `PASS (Confirmed ${u.risk})` : outcome} |`;
  }).join('\n');

  const reportText = renderReport({
    runNum,
    targetProject: config.targetProject || '.',
    scope: config.scope || 'Full Backend',
    framework: config.framework || framework,
    baseUrl,
    testRunner: config.testRunner || framework,
    newDependencies: config.newDependencies || 'None',
    scriptLocation: config.scriptLocation || '`tests/api/`',
    commandExecuted: aggregate.blocked && !runnerRaw ? 'Not executed' : (config.commandExecuted || `\`${framework}\``),
    safetyPreflight,
    endpoints,
    requiredTestIds,
    uiMismatches,
    aggregate,
    matrixRows,
    uiRows,
    failureDetails: buildFailureDetailsSection({ failureEntries, aggregate }),
    flakyDetails: buildFlakyDetailsSection({ aggregate, mappedById }),
    regressionDelta: delta,
    openApiDiffSummary: config.openApiDiffSummary || 'Not present',
    graphqlSummary: config.graphqlSummary || 'Not present',
    securityFuzz: config.securityFuzz || null,
    performance: config.performance || null,
    cleanupVerification: aggregate.blocked ? 'Not executed' : (config.cleanupVerification || 'PASS'),
    cleanedRecords: aggregate.blocked ? 'Not executed' : (config.cleanedRecords || 'Verified'),
    uncleanedRecords: config.uncleanedRecords || 'None',
    blockerStage: aggregate.stage,
    blockerError,
    rawRunnerOutput: runnerRaw || config.rawRunnerOutput || '',
  });
  fs.writeFileSync(reportPath, reportText, 'utf-8');

  const errors = validateArtifacts({
    inventoryText: invText,
    reportText,
    expected: {
      totalEndpoints: endpoints.length,
      totalRequired: requiredTestIds.length,
      totalUiMismatches: uiMismatches.length,
    },
  });
  if (errors.length) {
    throw new Error(`Generated artifact validation failed:\n${errors.join('\n')}`);
  }
  return { mode, inventoryPath, reportPath, aggregate };
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.length === 0) {
    console.log([
      'Usage:',
      '  node render-report.mjs --validate --inventory <path> --report <path>',
      '  node render-report.mjs --generate --config <run.json> [--runner-output <path>] [--framework <auto|node|playwright|jest|vitest|pytest|phpunit|go|trx|cargo|rspec>] [--runner-exit <code_int>] [--out-dir <blu-result/bluapi>]',
    ].join('\n'));
    process.exit(0);
  }
  const getArg = (name) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : null;
  };
  if (args.includes('--generate')) {
    const configPath = getArg('--config');
    if (!configPath) {
      console.error('Missing --config <run.json>');
      process.exit(2);
    }
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    const runnerOutPath = getArg('--runner-output');
    const runnerRaw = runnerOutPath && fs.existsSync(runnerOutPath) ? fs.readFileSync(runnerOutPath, 'utf-8') : '';
    const framework = getArg('--framework') || config.runnerFramework || 'auto';
    const outDir = getArg('--out-dir') || 'blu-result/bluapi';
    const runnerExitCode = Number(getArg('--runner-exit') ?? 0);
    const res = generateArtifactsFromConfig(config, { runnerRaw, framework, outDir, runnerExitCode });
    console.log(`[OK] Generated ${res.inventoryPath}${res.reportPath ? ` and ${res.reportPath} (${res.aggregate.overallStatus})` : ''}`);
    process.exit(0);
  }

  const inv = getArg('--inventory');
  const rep = getArg('--report');
  if (!inv || !rep) {
    console.error('Missing --inventory or --report argument');
    process.exit(2);
  }
  const errors = validateArtifacts({
    inventoryText: fs.readFileSync(inv, 'utf-8'),
    reportText: fs.readFileSync(rep, 'utf-8'),
  });
  if (errors.length) {
    for (const e of errors) console.error(`[FAIL] ${e}`);
    process.exit(1);
  }
  console.log('[OK] Artifacts valid');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
