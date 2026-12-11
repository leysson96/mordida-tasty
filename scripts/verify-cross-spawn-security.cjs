const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { resolve, join, relative, isAbsolute } = require('node:path');
const { mkdtempSync, writeFileSync, rmSync, realpathSync } = require('node:fs');
const { tmpdir } = require('node:os');

const root = process.env.AUDIT_DEPENDENCY_ROOT || resolve(__dirname, '..');
const localRequire = createRequire(resolve(root, 'package.json'));
const spawn = localRequire('cross-spawn');
if (!process.argv.includes('--probe')) {
  assert.equal(localRequire('cross-spawn/package.json').version, '7.1.2');
  assert.equal(typeof spawn.sync, 'function');
  assert.equal(typeof spawn._parse, 'function', 'Existing execa requires this contract');
}
assert.equal(spawn.sync(process.execPath, ['-e', 'process.exit(0)'], {
  timeout: 5000, windowsHide: true,
}).status, 0);
if (process.platform !== 'win32') {
  console.log('cross-spawn API PASS; Windows batch regression requires Windows.');
  process.exit(0);
}
const temporaryRoot = realpathSync(tmpdir());
const fixture = mkdtempSync(join(temporaryRoot, 'mordida-spawn-'));
try {
  const echo = join(fixture, 'args.cjs');
  const batch = join(fixture, 'args.cmd');
  writeFileSync(echo, 'process.stdout.write(JSON.stringify(process.argv.slice(2)))');
  writeFileSync(batch, `@"${process.execPath}" "${echo}" %*\r\n`);
  for (const value of ['plain', 'two words', 'a\\\\"b', 'trailing\\\\', 'a&b', 'a|b',
    'a<b', 'a>b', 'a^b', '%MORDIDA_TEST_EXPANSION%', '" & echo INJECTION_TEST & "']) {
    const result = spawn.sync(batch, [value, 'last'], {
      encoding: 'utf8', timeout: 5000, windowsHide: true,
      env: { ...process.env, MORDIDA_TEST_EXPANSION: 'fixture-only' },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout.trim()), [value, 'last']);
  }
  console.log('cross-spawn Windows batch arguments: PASS (11 cases, inert echo payload only).');
} finally {
  const inside = relative(temporaryRoot, realpathSync(fixture));
  assert.ok(inside.startsWith('mordida-spawn-') && !inside.includes('..') && !isAbsolute(inside));
  rmSync(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
