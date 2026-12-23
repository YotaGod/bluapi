import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('json-reporter maps test.todo to TODO and test.skip to SKIP with todo/skip audit flags', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-rep-'));
  const fixtureDir = path.resolve(import.meta.dirname);
  const sampleTest = path.join(tmpDir, 'sample.test.mjs');
  const outJson = path.join(tmpDir, 'out.json');

  fs.writeFileSync(
    sampleTest,
    [
      "import { test } from 'node:test';",
      "import assert from 'node:assert/strict';",
      "test('T-901 pass case', () => { assert.equal(1, 1); });",
      "test('T-902 skip case', { skip: true }, () => {});",
      "test.todo('T-903 todo case');",
    ].join('\n'),
    'utf-8'
  );

  try {
    const cleanEnv = { ...process.env };
    delete cleanEnv.NODE_TEST_CONTEXT;
    const res = spawnSync(
      process.execPath,
      ['--test', '--test-reporter=./json-reporter.mjs', `--test-reporter-destination=${outJson}`, sampleTest],
      { cwd: fixtureDir, env: cleanEnv, encoding: 'utf-8' }
    );
    assert.equal(res.status, 0);
    const parsed = JSON.parse(fs.readFileSync(outJson, 'utf-8'));
    assert.equal(parsed.results.length, 3);

    const tPass = parsed.results.find((r) => r.name === 'T-901 pass case');
    const tSkip = parsed.results.find((r) => r.name === 'T-902 skip case');
    const tTodo = parsed.results.find((r) => r.name === 'T-903 todo case');

    assert.equal(tPass.status, 'PASS');
    assert.equal(tPass.todo, false);

    assert.equal(tSkip.status, 'SKIP');
    assert.equal(tSkip.skip, true);

    assert.equal(tTodo.status, 'TODO');
    assert.equal(tTodo.todo, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('json-reporter ignores describe/suite events and never counts a T-xxx suite name as a test', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-suite-'));
  const fixtureDir = path.resolve(import.meta.dirname);
  const runSample = (fileName, source) => {
    const sampleTest = path.join(tmpDir, fileName);
    const outJson = path.join(tmpDir, `${fileName}.json`);
    fs.writeFileSync(sampleTest, source, 'utf-8');
    const cleanEnv = { ...process.env };
    delete cleanEnv.NODE_TEST_CONTEXT;
    const res = spawnSync(
      process.execPath,
      ['--test', '--test-reporter=./json-reporter.mjs', `--test-reporter-destination=${outJson}`, sampleTest],
      { cwd: fixtureDir, env: cleanEnv, encoding: 'utf-8' }
    );
    assert.equal(res.status, 0, res.stderr);
    return JSON.parse(fs.readFileSync(outJson, 'utf-8'));
  };

  try {
    const spoof = runSample(
      'spoof.test.mjs',
      [
        "import { describe, it } from 'node:test';",
        "import assert from 'node:assert/strict';",
        "describe('T-023 EP-001 POST /api/auth/register -> 400 Missing Password', () => {",
        "  it('T-024 EP-004 POST /api/notes -> 400 Wrong Content-Type (text/plain)', () => {",
        '    assert.equal(1, 1);',
        '  });',
        '});',
      ].join('\n')
    );
    assert.equal(spoof.results.length, 1);
    assert.equal(spoof.results[0].name, 'T-024 EP-004 POST /api/notes -> 400 Wrong Content-Type (text/plain)');
    assert.equal(spoof.results[0].kind, 'test');
    assert.equal(spoof.results.some((r) => r.name.startsWith('T-023')), false);

    const wrapper = runSample(
      'wrapper.test.mjs',
      [
        "import { describe, it } from 'node:test';",
        "import assert from 'node:assert/strict';",
        "describe('EP-004 notes suite', () => {",
        "  it('T-024 EP-004 POST /api/notes -> 400 Wrong Content-Type (text/plain)', () => {",
        '    assert.equal(1, 1);',
        '  });',
        '});',
      ].join('\n')
    );
    assert.equal(wrapper.results.length, 1);
    assert.equal(wrapper.results.every((r) => r.kind === 'test'), true);
    assert.equal(wrapper.results[0].name.startsWith('T-024'), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
