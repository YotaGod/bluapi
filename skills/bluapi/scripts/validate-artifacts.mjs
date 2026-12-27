import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ALLOWED_ENDPOINT_STATUSES = new Set(['PASS', 'FAIL', 'BLOCKED', 'unverified', 'partial', 'N/A']);

export const REQUIRED_REPORT_SECTIONS = [
  '## Metadata',
  '## Target Safety Preflight',
  '## Endpoint & UI Cross-Check Summary',
  '## Per-Endpoint Results Matrix',
  '## UI Blind-Spot Mismatch Results',
  '## Failure & Error Details',
  '## Flaky Tests',
  '## Regression Delta',
  '## Data Cleanup Status',
  '## Server / Environment Blockers',
  '## Raw Runner Output (Redacted)',
];

function stripTicks(value) {
  return String(value ?? '').trim().replace(/^`|`$/g, '');
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function metricLine(text, label) {
  const re = new RegExp(`^- \\*\\*${escapeRegExp(label)}:\\*\\* (.+)$`, 'm');
  const match = text.match(re);
  return match ? match[1].trim() : null;
}

function parseFraction(value, label, errors) {
  if (value === null) {
    errors.push(`Report missing metric: ${label}`);
    return null;
  }
  const match = value.match(/^(\d+)\/(\d+)/);
  if (!match) {
    errors.push(`Report metric '${label}' is not in n/total format: ${value}`);
    return null;
  }
  return { num: Number(match[1]), den: Number(match[2]) };
}

function parseCount(value, label, errors) {
  if (value === null) {
    errors.push(`Report missing metric: ${label}`);
    return null;
  }
  const match = value.match(/^(\d+)\b/);
  if (!match) {
    errors.push(`Report metric '${label}' is not an integer: ${value}`);
    return null;
  }
  return Number(match[1]);
}

function parsePercentMetric(value, label, errors) {
  if (value === null) {
    errors.push(`Report missing metric: ${label}`);
    return null;
  }
  const match = value.match(/^(\d+)(?:\/(\d+))?\s*\((\d+)%\)/);
  if (!match) {
    errors.push(`Report metric '${label}' is not in 'n (pct%)' or 'n/total (pct%)' format: ${value}`);
    return null;
  }
  return { count: Number(match[1]), den: match[2] !== undefined ? Number(match[2]) : null, pct: Number(match[3]) };
}

function parseInventory(inventoryText, errors) {
  const endpoints = new Map();
  const epSection = inventoryText.match(/## Endpoint Index\s*([\s\S]*?)(?:\n## |$)/);
  if (!epSection) {
    errors.push('Inventory missing ## Endpoint Index section');
  } else {
    for (const line of epSection[1].split(/\r?\n/)) {
      if (!line.startsWith('| `EP-')) continue;
      const cols = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cols.length < 8) continue;
      const id = stripTicks(cols[0]);
      const status = stripTicks(cols[7]);
      if (!ALLOWED_ENDPOINT_STATUSES.has(status)) {
        errors.push(`Inventory endpoint ${id} has invalid Test Status '${status}'`);
      }
      endpoints.set(id, { id, status, testIds: cols[6] });
    }
  }
  if (!inventoryText.includes('## OpenAPI / Swagger Contract Diff')) {
    errors.push('Inventory missing ## OpenAPI / Swagger Contract Diff section');
  }
  const nonPass = metricLine(inventoryText, 'Non-PASS Endpoints');
  if (nonPass === null) {
    errors.push('Inventory missing Non-PASS Endpoints summary');
  } else {
    const expectedNonPass = Array.from(endpoints.values()).filter((ep) => ep.status !== 'PASS').length;
    if (Number(nonPass) !== expectedNonPass) {
      errors.push(`Inventory Non-PASS Endpoints=${nonPass} does not match endpoint rows (${expectedNonPass})`);
    }
  }
  return endpoints;
}

function parseReportMatrix(reportText, errors) {
  const matrix = new Map();
  const section = reportText.match(/## Per-Endpoint Results Matrix\s*([\s\S]*?)(?:\n## |$)/);
  if (!section) {
    errors.push('Report missing ## Per-Endpoint Results Matrix section');
    return matrix;
  }
  for (const line of section[1].split(/\r?\n/)) {
    if (!line.startsWith('| `EP-')) continue;
    const cols = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 11) continue;
    const id = stripTicks(cols[0]);
    const status = stripTicks(cols[10]);
    if (!ALLOWED_ENDPOINT_STATUSES.has(status)) {
      errors.push(`Report matrix endpoint ${id} has invalid status '${status}'`);
    }
    matrix.set(id, { id, status });
  }
  return matrix;
}

export function validateArtifacts({ inventoryText, reportText, expected = {} } = {}) {
  const errors = [];
  if (typeof inventoryText !== 'string' || !inventoryText.trim()) {
    errors.push('Inventory text is missing or empty');
    return errors;
  }
  if (typeof reportText !== 'string' || !reportText.trim()) {
    errors.push('Report text is missing or empty');
    return errors;
  }

  for (const section of REQUIRED_REPORT_SECTIONS) {
    if (!reportText.includes(section)) errors.push(`Report missing required section: ${section}`);
  }

  const inventoryEndpoints = parseInventory(inventoryText, errors);
  const matrix = parseReportMatrix(reportText, errors);
  if (matrix.size !== inventoryEndpoints.size) {
    errors.push(`Report matrix endpoints (${matrix.size}) != inventory endpoints (${inventoryEndpoints.size})`);
  }
  for (const [id, invEp] of inventoryEndpoints) {
    const matrixEp = matrix.get(id);
    if (!matrixEp) errors.push(`Report matrix missing endpoint ${id}`);
    else if (matrixEp.status !== invEp.status) {
      errors.push(`Endpoint ${id} status mismatch: inventory=${invEp.status}, report matrix=${matrixEp.status}`);
    }
  }

  const overall = metricLine(reportText, 'Overall Status');
  if (!overall || !['PASS', 'FAIL', 'partial', 'BLOCKED'].includes(overall)) {
    errors.push(`Report has invalid or missing Overall Status: ${overall}`);
  }

  const totalEndpointsScope = parseCount(metricLine(reportText, 'Total Endpoints in Scope'), 'Total Endpoints in Scope', errors);
  const endpointsTested = parsePercentMetric(metricLine(reportText, 'Endpoints Tested'), 'Endpoints Tested', errors);
  const fullyVerified = parsePercentMetric(metricLine(reportText, 'Fully Verified Endpoints (Contract Coverage)'), 'Fully Verified Endpoints (Contract Coverage)', errors);
  const uiVerified = parsePercentMetric(metricLine(reportText, 'UI Mismatch Verification'), 'UI Mismatch Verification', errors);
  const totalExecuted = parseCount(metricLine(reportText, 'Total Test Cases Executed'), 'Total Test Cases Executed', errors);
  const requiredExecuted = parseFraction(metricLine(reportText, 'Required Tests Executed'), 'Required Tests Executed', errors);
  const requiredPassed = parseFraction(metricLine(reportText, 'Required Tests Passed'), 'Required Tests Passed', errors);
  const passed = parseCount(metricLine(reportText, 'Passed'), 'Passed', errors);
  const failed = parseCount(metricLine(reportText, 'Failed'), 'Failed', errors);
  const skipped = parseCount(metricLine(reportText, 'Skipped (SKIP/TODO)'), 'Skipped (SKIP/TODO)', errors);
  const unmappedPassed = parseCount(metricLine(reportText, 'Unmapped Tests Passed'), 'Unmapped Tests Passed', errors);
  const unmappedFailed = parseCount(metricLine(reportText, 'Unmapped Tests Failed'), 'Unmapped Tests Failed', errors);
  const unmappedSkipped = parseCount(metricLine(reportText, 'Unmapped Tests Skipped'), 'Unmapped Tests Skipped', errors);
  const flaky = parseCount(metricLine(reportText, 'Flaky Tests (retried)'), 'Flaky Tests (retried)', errors);
  const cleanupVerification = metricLine(reportText, 'Cleanup Verification');

  if (totalEndpointsScope !== null && inventoryEndpoints.size > 0 && totalEndpointsScope !== inventoryEndpoints.size) {
    errors.push(`Report Total Endpoints in Scope=${totalEndpointsScope} != inventory endpoint count (${inventoryEndpoints.size})`);
  }
  if (expected.totalEndpoints !== undefined && totalEndpointsScope !== null && totalEndpointsScope !== expected.totalEndpoints) {
    errors.push(`Report Total Endpoints in Scope=${totalEndpointsScope} != expected ${expected.totalEndpoints}`);
  }
  if (expected.totalRequired !== undefined) {
    if (requiredExecuted && requiredExecuted.den !== expected.totalRequired) {
      errors.push(`Required Tests Executed denominator=${requiredExecuted.den} != expected ${expected.totalRequired}`);
    }
    if (requiredPassed && requiredPassed.den !== expected.totalRequired) {
      errors.push(`Required Tests Passed denominator=${requiredPassed.den} != expected ${expected.totalRequired}`);
    }
  }
  if (expected.totalUiMismatches !== undefined && uiVerified && uiVerified.count > expected.totalUiMismatches) {
    errors.push(`UI Mismatch Verification count=${uiVerified.count} exceeds expected total ${expected.totalUiMismatches}`);
  }

  if (requiredExecuted && requiredPassed && passed !== null && failed !== null) {
    if (passed + failed !== requiredExecuted.num) {
      errors.push(`Passed (${passed}) + Failed (${failed}) != Required Tests Executed (${requiredExecuted.num})`);
    }
    if (requiredPassed.num !== passed) {
      errors.push(`Required Tests Passed (${requiredPassed.num}) != Passed (${passed})`);
    }
    if (requiredPassed.num > requiredExecuted.num) {
      errors.push(`Required Tests Passed (${requiredPassed.num}) > Required Tests Executed (${requiredExecuted.num})`);
    }
  }
  if (totalExecuted !== null && requiredExecuted && unmappedPassed !== null && unmappedFailed !== null) {
    if (totalExecuted !== requiredExecuted.num + unmappedPassed + unmappedFailed) {
      errors.push(`Total Test Cases Executed (${totalExecuted}) != Required Executed (${requiredExecuted.num}) + Unmapped Passed (${unmappedPassed}) + Unmapped Failed (${unmappedFailed})`);
    }
  }
  if (endpointsTested && totalEndpointsScope !== null && endpointsTested.count > totalEndpointsScope) {
    errors.push(`Endpoints Tested (${endpointsTested.count}) > Total Endpoints in Scope (${totalEndpointsScope})`);
  }
  if (fullyVerified && endpointsTested && fullyVerified.count > endpointsTested.count) {
    errors.push(`Fully Verified Endpoints (${fullyVerified.count}) > Endpoints Tested (${endpointsTested.count})`);
  }
  if (uiVerified && uiVerified.pct > 100) errors.push(`UI Mismatch Verification percentage > 100: ${uiVerified.pct}%`);

  const preflightResult = metricLine(reportText, 'Result');
  if (preflightResult && preflightResult.startsWith('BLOCKED') && overall !== 'BLOCKED') {
    errors.push(`Target Safety Preflight is BLOCKED but Overall Status is ${overall}`);
  }

  const perfThresholds = metricLine(reportText, 'Thresholds Passed');
  const fuzzCrashesLine = metricLine(reportText, 'Unhandled 5xx / Crashes Detected');
  const fuzzCrashes = fuzzCrashesLine !== null ? Number(fuzzCrashesLine.match(/^(\d+)/)?.[1] ?? 0) : 0;

  if (overall === 'PASS') {
    if (failed !== 0 || unmappedFailed !== 0) errors.push('Overall PASS requires Failed=0 and Unmapped Tests Failed=0');
    if (skipped !== 0 || unmappedSkipped !== 0) errors.push('Overall PASS requires 0 skipped/TODO tests');
    if (unmappedPassed !== 0) errors.push('Overall PASS requires 0 unmapped tests');
    if (requiredExecuted && requiredPassed && requiredExecuted.num !== requiredExecuted.den) {
      errors.push('Overall PASS requires all required tests executed');
    }
    if (requiredPassed && requiredExecuted && requiredPassed.num !== requiredPassed.den) {
      errors.push('Overall PASS requires all required tests passed');
    }
    if (totalEndpointsScope !== null && (endpointsTested?.count !== totalEndpointsScope || fullyVerified?.count !== totalEndpointsScope)) {
      errors.push('Overall PASS requires all endpoints tested and fully verified');
    }
    if (cleanupVerification !== 'PASS') errors.push(`Overall PASS requires Cleanup Verification: PASS (found ${cleanupVerification})`);
    if (flaky !== null && flaky > 0) errors.push('Overall PASS cannot have flaky/retried tests');
    if (perfThresholds === 'FAIL') errors.push('Overall PASS cannot have Thresholds Passed: FAIL');
    if (fuzzCrashes > 0) errors.push(`Overall PASS cannot have Unhandled 5xx / Crashes Detected > 0 (found ${fuzzCrashes})`);
    for (const ep of inventoryEndpoints.values()) {
      if (ep.status !== 'PASS') errors.push(`Overall PASS requires all inventory endpoints PASS (found ${ep.id}=${ep.status})`);
    }
  } else if (overall === 'BLOCKED') {
    if (requiredExecuted && requiredExecuted.num !== 0) errors.push('Overall BLOCKED requires Required Tests Executed=0');
    if (requiredPassed && requiredPassed.num !== 0) errors.push('Overall BLOCKED requires Required Tests Passed=0');
    if (passed !== 0 || failed !== 0) errors.push('Overall BLOCKED requires Passed=0 and Failed=0');
    if (totalExecuted !== 0) errors.push('Overall BLOCKED requires Total Test Cases Executed=0');
    if (endpointsTested?.count !== 0 || fullyVerified?.count !== 0) errors.push('Overall BLOCKED requires 0 endpoints tested/verified');
    if (uiVerified?.count !== 0) errors.push('Overall BLOCKED requires 0 UI mismatches verified');
  } else if (overall === 'FAIL') {
    if ((failed ?? 0) === 0 && (unmappedFailed ?? 0) === 0 && perfThresholds !== 'FAIL' && fuzzCrashes === 0) {
      errors.push('Overall FAIL requires at least one failed test, performance threshold failure, or fuzz crash');
    }
  } else if (overall === 'partial') {
    if ((failed ?? 0) > 0 || (unmappedFailed ?? 0) > 0 || perfThresholds === 'FAIL' || fuzzCrashes > 0) {
      errors.push('Overall partial cannot have failed tests, performance threshold failures, or fuzz crashes (use FAIL)');
    }
  }

  if (cleanupVerification && !['PASS', 'FAIL', 'Not executed'].includes(cleanupVerification)) {
    errors.push(`Invalid Cleanup Verification value: ${cleanupVerification}`);
  }
  if (cleanupVerification === 'Not executed' && totalExecuted !== null && totalExecuted > 0) {
    errors.push('Cleanup Verification cannot be Not executed when tests were executed');
  }

  return errors;
}

function main() {
  const args = process.argv.slice(2);
  const getArg = (name) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : null;
  };
  const inventoryPath = getArg('--inventory');
  const reportPath = getArg('--report');
  if (!inventoryPath || !reportPath) {
    console.error('Usage: node validate-artifacts.mjs --inventory <api-inventory.md> --report <run test (N).md>');
    process.exit(2);
  }
  const errors = validateArtifacts({
    inventoryText: fs.readFileSync(inventoryPath, 'utf-8'),
    reportText: fs.readFileSync(reportPath, 'utf-8'),
  });
  if (errors.length) {
    for (const error of errors) console.error(`[FAIL] ${error}`);
    process.exit(1);
  }
  console.log('[OK] Inventory and report artifacts are consistent');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
