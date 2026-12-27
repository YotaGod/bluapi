export function blockerReason(stage) {
  switch (stage) {
    case 'Target Safety Preflight': return 'target safety preflight blocked';
    case 'Server Startup': return 'server startup failure';
    case 'Health-Check Timeout': return 'health-check timeout';
    case 'Port In Use': return 'port in use';
    case 'Runner Missing': return 'runner missing';
    case 'Runner Failure': return 'runner failure';
    case 'No Tests Collected': return 'no tests collected (empty reporter)';
    case 'All Tests Skipped': return 'all tests skipped';
    case 'No Required Tests Executed': return '0 required in-scope tests executed';
    case 'Data Cleanup': return 'data cleanup failed';
    default: return 'runner/reporter failure';
  }
}

function flagsOf(entry) {
  return {
    skip: Boolean(entry?.flags?.skip || entry?.skip),
    todo: Boolean(entry?.flags?.todo || entry?.todo || entry?.status === 'TODO'),
    xfail: Boolean(entry?.flags?.xfail || entry?.xfail),
    xpass: Boolean(entry?.flags?.xpass || entry?.xpass),
    incomplete: Boolean(entry?.flags?.incomplete || entry?.incomplete),
    flaky: Boolean(entry?.flags?.flaky || entry?.flaky),
  };
}

function skippedStatusOf(entry) {
  const flags = flagsOf(entry);
  if (flags.incomplete) return 'incomplete';
  if (flags.todo || entry?.status === 'TODO') return 'todo';
  if (flags.xfail) return 'xfail';
  if (flags.xpass) return 'xpass';
  if (flags.skip || entry?.status === 'SKIP') return 'explicit';
  return null;
}

export function aggregateReport({
  requiredTestIds = [],
  mappedResults = [],
  unmappedResults = [],
  endpoints = [],
  uiMismatches = [],
  runnerFailed = false,
  blockerStage = 'None',
  cleanupFailed = false,
  performance = null,
  securityFuzz = null,
} = {}) {
  const required = Array.from(new Set(requiredTestIds));
  let requiredPassed = 0;
  let requiredFailed = 0;
  let requiredSkipped = 0;
  let unmappedPassed = 0;
  let unmappedFailed = 0;
  let unmappedSkipped = 0;
  let flakyCount = 0;

  const testResults = new Map();
  const todoTestIds = new Set();
  const incompleteTestIds = new Set();
  const xfailTestIds = new Set();
  const xpassTestIds = new Set();
  const skipTestIds = new Set();
  const flakyTestIds = new Set();
  const normalizedUnmapped = [];

  const recordSkipFlags = (id, entry) => {
    const kind = skippedStatusOf(entry);
    if (kind === 'todo') todoTestIds.add(id);
    else if (kind === 'incomplete') incompleteTestIds.add(id);
    else if (kind === 'xfail') xfailTestIds.add(id);
    else if (kind === 'xpass') xpassTestIds.add(id);
    else if (kind === 'explicit') skipTestIds.add(id);
  };

  for (const entry of mappedResults) {
    const id = entry.id;
    const status = entry.status === 'TODO' ? 'TODO' : (entry.status === 'SKIP' ? 'SKIP' : entry.status);
    if (!['PASS', 'FAIL', 'SKIP', 'TODO'].includes(status)) {
      throw new Error(`Invalid mapped result status for ${id}: ${status}`);
    }
    testResults.set(id, status);
    const flags = flagsOf(entry);
    if (flags.flaky) {
      flakyCount += 1;
      flakyTestIds.add(id);
    }
    if (status === 'PASS') requiredPassed += 1;
    else if (status === 'FAIL') requiredFailed += 1;
    else {
      requiredSkipped += 1;
      recordSkipFlags(id, entry);
    }
  }

  for (const entry of unmappedResults) {
    const flags = flagsOf(entry);
    if (flags.flaky) flakyCount += 1;
    const isSkip = entry.status === 'SKIP' || entry.status === 'TODO';
    normalizedUnmapped.push({ ...entry, flags });
    if (entry.status === 'FAIL') unmappedFailed += 1;
    else if (isSkip) unmappedSkipped += 1;
    else unmappedPassed += 1;
  }

  const requiredExecutedRaw = requiredPassed + requiredFailed;
  const totalExecutedRaw = requiredExecutedRaw + unmappedPassed + unmappedFailed;
  const totalSkippedRaw = requiredSkipped + unmappedSkipped;

  let stage = blockerStage || 'None';
  let observedNote = 'None';
  let blocked = false;

  if (runnerFailed) {
    blocked = true;
    const observedTotal = requiredPassed + requiredFailed + requiredSkipped + unmappedPassed + unmappedFailed + unmappedSkipped;
    observedNote = observedTotal > 0
      ? `${requiredPassed} mapped passed, ${requiredFailed} mapped failed, ${requiredSkipped} mapped skipped, ${unmappedPassed} unmapped passed, ${unmappedFailed} unmapped failed, ${unmappedSkipped} unmapped skipped (invalidated: ${blockerReason(stage)})`
      : `0 tests accepted: ${blockerReason(stage)}`;
    requiredPassed = 0;
    requiredFailed = 0;
    requiredSkipped = 0;
    unmappedPassed = 0;
    unmappedFailed = 0;
    unmappedSkipped = 0;
  } else if (requiredExecutedRaw === 0) {
    blocked = true;
    if (totalExecutedRaw > 0) {
      observedNote = `${unmappedPassed} unmapped passed, ${unmappedFailed} unmapped failed, ${unmappedSkipped} unmapped skipped, ${requiredSkipped} required skipped (not accepted: 0 required in-scope tests executed)`;
      unmappedPassed = 0;
      unmappedFailed = 0;
      unmappedSkipped = 0;
    } else {
      observedNote = totalSkippedRaw > 0
        ? '0 tests accepted: 0 required in-scope tests executed (all required tests were SKIP/TODO)'
        : '0 tests accepted: no tests collected';
    }
    if (stage === 'None') {
      stage = totalExecutedRaw > 0
        ? 'No Required Tests Executed'
        : (totalSkippedRaw > 0 ? 'All Tests Skipped' : 'No Tests Collected');
    }
  }

  const epStatuses = {};
  let endpointsTested = 0;
  let fullyVerified = 0;
  for (const ep of endpoints) {
    if (blocked) {
      epStatuses[ep.id] = 'BLOCKED';
      continue;
    }
    const outcomes = ep.testIds.map((id) => testResults.get(id)).filter(Boolean);
    const epExecuted = outcomes.filter((s) => s === 'PASS' || s === 'FAIL');
    if (epExecuted.length === 0) {
      epStatuses[ep.id] = outcomes.some((s) => s === 'SKIP' || s === 'TODO') ? 'BLOCKED' : 'unverified';
    } else {
      endpointsTested += 1;
      if (outcomes.includes('FAIL')) epStatuses[ep.id] = 'FAIL';
      else if (outcomes.some((s) => s === 'SKIP' || s === 'TODO') || outcomes.length < ep.testIds.length) epStatuses[ep.id] = 'partial';
      else {
        epStatuses[ep.id] = 'PASS';
        fullyVerified += 1;
      }
    }
  }

  const missingRequiredIds = blocked
    ? []
    : required.filter((id) => !testResults.has(id) || testResults.get(id) === 'SKIP' || testResults.get(id) === 'TODO');
  const uiVerifiedCount = blocked
    ? 0
    : uiMismatches.filter((u) => testResults.get(u.testId) === 'PASS').length;
  const allUiPassed = uiVerifiedCount === uiMismatches.length;
  const epVals = Object.values(epStatuses);

  const requiredExecuted = requiredPassed + requiredFailed;
  const executedCount = blocked ? 0 : requiredPassed + requiredFailed + unmappedPassed + unmappedFailed;
  const skippedCount = requiredSkipped + unmappedSkipped;
  const totalFailedCount = requiredFailed + unmappedFailed;

  const perfThresholdFailed = Boolean(performance && performance.thresholdsPassed === false);
  const fuzzCrashDetected = Boolean(securityFuzz && Number(securityFuzz.fuzzCrashes500 || 0) > 0);

  let overallStatus;
  if (blocked) {
    overallStatus = 'BLOCKED';
  } else if (totalFailedCount > 0 || epVals.includes('FAIL') || perfThresholdFailed || fuzzCrashDetected) {
    overallStatus = 'FAIL';
  } else if (
    epVals.includes('partial') ||
    epVals.includes('unverified') ||
    epVals.includes('BLOCKED') ||
    !allUiPassed ||
    skippedCount > 0 ||
    normalizedUnmapped.length > 0 ||
    missingRequiredIds.length > 0 ||
    fullyVerified < endpoints.length ||
    cleanupFailed ||
    flakyCount > 0
  ) {
    overallStatus = 'partial';
  } else {
    overallStatus = 'PASS';
  }

  return {
    blocked,
    stage,
    observedNote,
    overallStatus,
    requiredPassed,
    requiredFailed,
    requiredSkipped,
    unmappedPassed,
    unmappedFailed,
    unmappedSkipped,
    requiredExecuted,
    executedCount,
    skippedCount,
    totalFailedCount,
    endpointsTested,
    fullyVerified,
    epStatuses,
    missingRequiredIds,
    uiVerifiedCount,
    flakyCount,
    flakyTestIds,
    cleanupFailed,
    perfThresholdFailed,
    fuzzCrashDetected,
    testResults,
    todoTestIds,
    incompleteTestIds,
    xfailTestIds,
    xpassTestIds,
    skipTestIds,
    unmappedTests: normalizedUnmapped,
  };
}
