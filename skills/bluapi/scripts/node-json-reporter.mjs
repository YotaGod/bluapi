export default async function* nodeJsonReporter(source) {
  const results = [];
  for await (const event of source) {
    if (event.type === 'test:pass' || event.type === 'test:fail') {
      // Node emits test:pass/test:fail for suites (describe) as well as tests.
      // Suites are containers, not executed test cases; never count them.
      if (event.data?.details?.type === 'suite') continue;
      const err = event.data?.details?.error;
      const cause = err?.cause || err;
      const isSkip = Boolean(event.data?.skip);
      const isTodo = Boolean(event.data?.todo);
      results.push({
        name: event.data.name,
        kind: 'test',
        status: isTodo ? 'TODO' : (isSkip ? 'SKIP' : (event.type === 'test:pass' ? 'PASS' : 'FAIL')),
        skip: isSkip,
        todo: isTodo,
        xfail: false,
        xpass: false,
        incomplete: false,
        flaky: false,
        expected: cause?.expected !== undefined ? String(cause.expected) : null,
        actual: cause?.actual !== undefined ? String(cause.actual) : null,
        message: cause?.message || null,
      });
    }
  }
  yield JSON.stringify({ results }) + '\n';
}
