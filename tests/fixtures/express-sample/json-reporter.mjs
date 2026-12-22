export default async function* jsonReporter(source) {
  const results = [];
  for await (const event of source) {
    if (event.type === 'test:pass' || event.type === 'test:fail') {
      const err = event.data?.details?.error;
      const cause = err?.cause || err;
      const isSkip = Boolean(event.data?.skip);
      const isTodo = Boolean(event.data?.todo);
      results.push({
        name: event.data.name,
        status: (isSkip || isTodo) ? 'SKIP' : (event.type === 'test:pass' ? 'PASS' : 'FAIL'),
        skip: isSkip,
        todo: isTodo,
        expected: cause?.expected !== undefined ? String(cause.expected) : null,
        actual: cause?.actual !== undefined ? String(cause.actual) : null,
        message: cause?.message || null,
      });
    }
  }
  yield JSON.stringify({ results }) + '\n';
}
