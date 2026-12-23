export const TEST_STATUSES = new Set(['PASS', 'FAIL', 'SKIP', 'TODO']);

export function extractTestId(name) {
  const text = String(name ?? '');
  const match = text.match(/(?:^|[/\\:\s.\[(])(?:test_)?T[-_](\d{3})(?=[_\s.\-:\])]|$)/);
  return match ? `T-${match[1]}` : null;
}

function decodeXml(value) {
  return String(value ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

function parseAttributes(raw) {
  const attrs = {};
  const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = re.exec(raw || '')) !== null) {
    attrs[match[1]] = decodeXml(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

function normalizeRawStatus(rawStatus, flags = {}) {
  if (flags.todo) return 'TODO';
  if (flags.skip || flags.xfail || flags.xpass || flags.incomplete) return 'SKIP';
  const value = String(rawStatus ?? '').trim().toLowerCase();
  if (value === 'todo' || value === 'inconclusive') return 'TODO';
  if (['skip', 'skipped', 'pending', 'disabled', 'ignored', 'notexecuted', 'xfail', 'xpass', 'incomplete'].includes(value)) return 'SKIP';
  if (['pass', 'passed', 'expected', 'ok', 'success'].includes(value)) return 'PASS';
  if (['fail', 'failed', 'unexpected', 'error', 'aborted', 'timedout', 'timeout', 'timed_out', 'timed-out', 'interrupted'].includes(value)) return 'FAIL';
  throw new Error(`Invalid runner status: ${JSON.stringify(rawStatus)}`);
}

function makeEntry({ name, status, flags = {}, raw = null, message = '', expected = null, actual = null, file = null }) {
  const cleanFlags = {
    skip: Boolean(flags.skip),
    todo: Boolean(flags.todo),
    xfail: Boolean(flags.xfail),
    xpass: Boolean(flags.xpass),
    incomplete: Boolean(flags.incomplete),
    flaky: Boolean(flags.flaky),
  };
  const finalStatus = cleanFlags.todo || cleanFlags.incomplete ? 'TODO' : normalizeRawStatus(status, cleanFlags);
  return {
    id: extractTestId(name),
    name: String(name),
    kind: 'test',
    status: finalStatus,
    ...cleanFlags,
    flags: cleanFlags,
    message: message || '',
    expected,
    actual,
    file,
    raw,
  };
}

export function normalizeNodeEnvelope(input) {
  const payload = typeof input === 'string' ? JSON.parse(input) : input;
  if (!payload || !Array.isArray(payload.results)) {
    throw new Error('Invalid reporter JSON: missing results array');
  }
  const entries = [];
  for (const item of payload.results) {
    if (item?.kind === 'suite') continue;
    if (typeof item?.name !== 'string') {
      throw new Error(`Invalid reporter entry schema: ${JSON.stringify(item)}`);
    }
    if (item.kind !== undefined && item.kind !== 'test') {
      throw new Error(`Invalid reporter entry schema: ${JSON.stringify(item)}`);
    }
    const flags = {
      skip: item.skip === true || item.status === 'SKIP',
      todo: item.todo === true || item.status === 'TODO',
      xfail: item.xfail === true,
      xpass: item.xpass === true,
      incomplete: item.incomplete === true,
      flaky: item.flaky === true,
    };
    if (flags.todo) flags.skip = false;
    if (flags.xfail || flags.xpass || flags.incomplete) flags.skip = false;
    entries.push(makeEntry({
      name: item.name,
      status: item.status,
      flags,
      raw: item,
      message: item.message || '',
      expected: item.expected ?? null,
      actual: item.actual ?? null,
      file: item.file ?? null,
    }));
  }
  return entries;
}

export function parsePlaywrightJson(input) {
  const payload = typeof input === 'string' ? JSON.parse(input) : input;
  const entries = [];
  const walk = (suites, suitePath = []) => {
    for (const suite of suites || []) {
      const nextPath = suite.title ? [...suitePath, suite.title] : suitePath;
      for (const spec of suite.specs || []) {
        for (const test of spec.tests || []) {
          const annotations = test.annotations || [];
          const annotationTypes = annotations.map((a) => String(a?.type || '').toLowerCase());
          const flags = {
            skip: annotationTypes.includes('skip'),
            todo: annotationTypes.includes('fixme'),
            flaky: test.status === 'flaky' || (test.results || []).some((r) => r.status === 'flaky'),
          };
          const results = test.results || [];
          const failedResult = results.find((r) => ['failed', 'timedOut', 'interrupted'].includes(r.status));
          let status;
          if (flags.todo || flags.skip || test.status === 'skipped') {
            status = flags.todo ? 'TODO' : 'SKIP';
          } else if (test.status === 'unexpected' || failedResult) {
            status = 'FAIL';
          } else if (test.status === 'expected' || test.status === 'flaky' || results.some((r) => r.status === 'passed')) {
            status = 'PASS';
          } else {
            status = 'SKIP';
            flags.skip = true;
          }
          const err = failedResult?.error || failedResult?.errors?.[0];
          entries.push(makeEntry({
            name: spec.title,
            status,
            flags,
            raw: { suitePath: nextPath, spec: { title: spec.title, file: spec.file, line: spec.line }, test },
            message: err?.message || failedResult?.errors?.map((e) => e.message).filter(Boolean).join('; ') || '',
            expected: err?.expected ?? null,
            actual: err?.actual ?? null,
            file: spec.file ?? null,
          }));
        }
      }
      walk(suite.suites, nextPath);
    }
  };
  walk(payload?.suites || []);
  return entries;
}

export function parseJestVitestJson(input) {
  const payload = typeof input === 'string' ? JSON.parse(input) : input;
  const entries = [];
  for (const fileResult of payload?.testResults || []) {
    for (const assertion of fileResult.assertionResults || []) {
      const rawStatus = String(assertion.status || '').toLowerCase();
      const flags = {
        todo: rawStatus === 'todo',
        skip: ['skipped', 'pending', 'disabled'].includes(rawStatus),
      };
      const name = assertion.title || assertion.fullName || assertion.ancestorTitles?.join(' ') || '';
      entries.push(makeEntry({
        name,
        status: rawStatus,
        flags,
        raw: { file: fileResult.name, assertion },
        message: (assertion.failureMessages || []).join('\n'),
        file: fileResult.name ?? null,
      }));
    }
  }
  return entries;
}

export function parseGoTestJson(input) {
  let events;
  if (Array.isArray(input)) {
    events = input;
  } else {
    const text = String(input ?? '');
    events = [];
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        events.push(JSON.parse(trimmed));
      } catch {
        // Ignore non-JSON noise emitted before/after `go test -json`.
      }
    }
  }

  const tests = new Map();
  for (const event of events) {
    if (!event || !event.Test) continue;
    const action = String(event.Action || '').toLowerCase();
    if (!['pass', 'fail', 'skip'].includes(action)) continue;
    const key = `${event.Package || ''}\u0000${event.Test}`;
    tests.set(key, { event, action });
  }

  const testNames = Array.from(tests.values()).map(({ event }) => event.Test);
  const entries = [];
  for (const { event, action } of tests.values()) {
    // Go emits a result for parent tests that contain subtests. Parent tests are
    // containers (like suite/describe) when a child test exists.
    if (testNames.some((other) => other !== event.Test && other.startsWith(`${event.Test}/`))) continue;
    const flags = { skip: action === 'skip' };
    entries.push(makeEntry({
      name: event.Test,
      status: action,
      flags,
      raw: event,
      file: event.Package || null,
    }));
  }
  return entries;
}

export function parseJUnitXml(input) {
  const xml = String(input ?? '');
  const entries = [];
  const testcaseRe = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
  let match;
  while ((match = testcaseRe.exec(xml)) !== null) {
    const attrs = parseAttributes(match[1]);
    const body = match[2] || '';
    const name = attrs.name || '';
    const flags = {};
    let status = 'PASS';
    let message = '';

    const failure = body.match(/<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/i);
    const skipped = body.match(/<skipped\b([^>]*?)(?:\/>|>([\s\S]*?)<\/skipped>)/i);
    const props = body.match(/<property\b([^>]*?)\/?>/gi) || [];
    const propNames = props.map((p) => parseAttributes(p).name || '').map((v) => v.toLowerCase());

    if (failure) {
      status = 'FAIL';
      const failAttrs = parseAttributes(failure[2] || '');
      message = failAttrs.message || decodeXml(failure[3] || '') || 'Test failed';
    } else if (skipped) {
      const skipAttrs = parseAttributes(skipped[1] || '');
      const skipText = `${skipAttrs.type || ''} ${skipAttrs.message || ''} ${decodeXml(skipped[2] || '')}`.toLowerCase();
      if (skipText.includes('incomplete')) {
        flags.incomplete = true;
        status = 'TODO';
      } else if (skipText.includes('xfail')) {
        flags.xfail = true;
        status = 'SKIP';
      } else if (skipText.includes('xpass')) {
        flags.xpass = true;
        status = 'SKIP';
      } else {
        flags.skip = true;
        status = 'SKIP';
      }
      message = skipAttrs.message || decodeXml(skipped[2] || '') || '';
    } else if (propNames.some((n) => n.includes('xfail'))) {
      flags.xfail = true;
      status = 'SKIP';
    } else if (propNames.some((n) => n.includes('xpass'))) {
      flags.xpass = true;
      status = 'SKIP';
    } else if (propNames.some((n) => n.includes('incomplete'))) {
      flags.incomplete = true;
      status = 'TODO';
    }

    entries.push(makeEntry({
      name: attrs.classname ? `${attrs.classname}::${name}` : name,
      status,
      flags,
      raw: { attrs, body },
      message,
      file: attrs.file || attrs.classname || null,
    }));
  }
  return entries;
}

export function parseDotnetTrx(input) {
  const xml = String(input ?? '');
  const entries = [];
  const resultRe = /<UnitTestResult\b([^>]*?)(?:\/>|>([\s\S]*?)<\/UnitTestResult>)/g;
  let match;
  while ((match = resultRe.exec(xml)) !== null) {
    const attrs = parseAttributes(match[1]);
    const body = match[2] || '';
    const outcome = String(attrs.outcome || '').trim().toLowerCase();
    const msgMatch = body.match(/<Message\b[^>]*>([\s\S]*?)<\/Message>/i);
    const stackMatch = body.match(/<StackTrace\b[^>]*>([\s\S]*?)<\/StackTrace>/i);
    const message = [decodeXml(msgMatch?.[1] || ''), decodeXml(stackMatch?.[1] || '')].filter(Boolean).join('\n').trim();
    const flags = {
      skip: outcome === 'notexecuted',
      todo: outcome === 'inconclusive',
    };
    entries.push(makeEntry({
      name: attrs.testName || '',
      status: outcome || 'failed',
      flags,
      raw: { attrs, body },
      message,
    }));
  }
  return entries;
}

export function parseCargoTest(input) {
  const text = String(input ?? '');
  const entries = [];
  const lines = text.split(/\r?\n/);

  // Try libtest JSON lines first (`cargo test -- -Z unstable-options --format json`).
  const jsonLines = [];
  let sawJsonTestEvent = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && obj.type === 'test' && ['ok', 'failed', 'ignored'].includes(obj.event)) {
        sawJsonTestEvent = true;
        jsonLines.push(obj);
      }
    } catch {
      // Not a JSON event line.
    }
  }
  if (sawJsonTestEvent) {
    for (const ev of jsonLines) {
      entries.push(makeEntry({
        name: ev.name || '',
        status: ev.event,
        flags: { skip: ev.event === 'ignored' },
        raw: ev,
        message: ev.stdout || '',
      }));
    }
    return entries;
  }

  // Fallback to standard `cargo test` human output (`test <name> ... ok|FAILED|ignored`).
  const failureOutputs = new Map();
  const blockRe = /^----\s+([^\s]+)\s+stdout\s+----\r?\n([\s\S]*?)(?=\r?\n----\s+|\r?\nfailures:|\r?\ntest result:|$)/gm;
  let blockMatch;
  while ((blockMatch = blockRe.exec(text)) !== null) {
    failureOutputs.set(blockMatch[1], blockMatch[2].trim());
  }

  for (const line of lines) {
    const m = line.match(/^test\s+([^\s]+)\s+\.\.\.\s+(ok|FAILED|ignored)(?:\s*\(.*\))?\s*$/);
    if (!m) continue;
    const [, testName, rawStatus] = m;
    entries.push(makeEntry({
      name: testName,
      status: rawStatus,
      flags: { skip: rawStatus === 'ignored' },
      raw: line,
      message: rawStatus === 'FAILED' ? (failureOutputs.get(testName) || 'cargo test failed') : '',
    }));
  }
  return entries;
}

export function parseRSpecJson(input) {
  const payload = typeof input === 'string' ? JSON.parse(input) : input;
  const entries = [];
  for (const ex of payload?.examples || []) {
    const rawStatus = String(ex.status || '').toLowerCase();
    const pendingMsg = String(ex.pending_message || '');
    const isTodo = rawStatus === 'pending' && /\btodo\b|\bunimplemented\b/i.test(pendingMsg);
    const flags = {
      skip: rawStatus === 'pending' && !isTodo,
      todo: isTodo,
    };
    entries.push(makeEntry({
      name: ex.full_description || ex.description || '',
      status: isTodo ? 'TODO' : rawStatus,
      flags,
      raw: ex,
      message: ex.exception?.message || pendingMsg || '',
      file: ex.file_path ?? null,
    }));
  }
  return entries;
}

export function parseDartTestJson(input) {
  const lines = String(input ?? "").split(/\r?\n/);
  const tests = new Map();
  const errors = new Map();
  const entries = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    let ev;
    try {
      ev = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (ev.type === "testStart" && ev.test && typeof ev.test.id === "number") {
      tests.set(ev.test.id, ev.test);
    } else if (ev.type === "error" && typeof ev.testID === "number") {
      const prev = errors.get(ev.testID) || [];
      if (ev.error) prev.push(String(ev.error));
      errors.set(ev.testID, prev);
    } else if (ev.type === "testDone" && typeof ev.testID === "number") {
      if (ev.hidden === true) continue;
      const info = tests.get(ev.testID);
      if (!info || !info.name) continue;
      const skipped = Boolean(ev.skipped);
      const status = skipped ? "SKIP" : ev.result === "success" ? "PASS" : "FAIL";
      entries.push(makeEntry({
        name: info.name,
        status,
        flags: { skip: skipped },
        raw: ev,
        message: (errors.get(ev.testID) || []).join("\n"),
        file: info.url || null,
      }));
    }
  }
  return entries;
}

export function normalizeRunnerResults(input, { framework = 'auto' } = {}) {
  const kind = String(framework || 'auto').toLowerCase();
  if (kind === 'node' || kind === 'node-envelope' || kind === 'node-test') {
    return normalizeNodeEnvelope(input);
  }
  if (kind === 'playwright') return parsePlaywrightJson(input);
  if (kind === 'jest' || kind === 'vitest') return parseJestVitestJson(input);
  if (kind === 'go') return parseGoTestJson(input);
  if (kind === 'pytest' || kind === 'phpunit' || kind === 'junit' || kind === 'deno' || kind === 'exunit') {
    return parseJUnitXml(input);
  }
  if (kind === 'trx' || kind === 'dotnet') return parseDotnetTrx(input);
  if (kind === 'rust' || kind === 'cargo') return parseCargoTest(input);
  if (kind === 'rspec' || kind === 'ruby') return parseRSpecJson(input);
  if (kind === 'dart' || kind === 'flutter') return parseDartTestJson(input);

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('<')) {
      if (/<UnitTestResult\b|<TestRun\b/i.test(trimmed)) return parseDotnetTrx(trimmed);
      return parseJUnitXml(trimmed);
    }
    try {
      return normalizeRunnerResults(JSON.parse(trimmed), { framework: 'auto' });
    } catch (err) {
      if (!/Unexpected|JSON/.test(err.message || '')) throw err;
      if (/"type"\s*:\s*"testStart"/.test(trimmed)) return parseDartTestJson(trimmed);
      if (/^test\s+\S+\s+\.\.\.\s+(?:ok|FAILED|ignored)/m.test(trimmed) || /"type"\s*:\s*"test"/.test(trimmed)) {
        return parseCargoTest(trimmed);
      }
      return parseGoTestJson(trimmed);
    }
  }
  if (Array.isArray(input)) {
    if (input.length > 0 && input.every((item) => item && typeof item === 'object' && 'Action' in item)) {
      return parseGoTestJson(input);
    }
    return normalizeNodeEnvelope({ results: input });
  }
  if (input && typeof input === 'object') {
    if (Array.isArray(input.results)) return normalizeNodeEnvelope(input);
    if (Array.isArray(input.suites)) return parsePlaywrightJson(input);
    if (Array.isArray(input.testResults)) return parseJestVitestJson(input);
    if (Array.isArray(input.examples)) return parseRSpecJson(input);
  }
  throw new Error('Unsupported runner result format');
}

export function indexRunnerResults(results, { requiredTestIds = [], knownTestIds = null } = {}) {
  const known = new Set(knownTestIds || requiredTestIds);
  const mapped = [];
  const unmapped = [];
  const byId = new Map();

  for (const entry of results || []) {
    if (entry?.kind === 'suite') continue;
    if (typeof entry?.name !== 'string' || !TEST_STATUSES.has(entry.status)) {
      throw new Error(`Invalid runner entry schema: ${JSON.stringify(entry)}`);
    }
    const id = entry.id || extractTestId(entry.name);
    if (!id || !known.has(id)) {
      unmapped.push({ ...entry, id });
      continue;
    }
    if (byId.has(id)) {
      const err = new Error(`Duplicate test ID '${id}' reported in runner stream.`);
      err.code = 'DUPLICATE_TEST_ID';
      err.testId = id;
      throw err;
    }
    const normalized = { ...entry, id };
    byId.set(id, normalized);
    mapped.push(normalized);
  }

  return { mapped, unmapped, byId };
}
