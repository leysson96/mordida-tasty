const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

// One-off, reproducible layout repair; never invent package versions/integrities.
assert.equal(process.argv[2], '--apply', 'Explicit --apply required');
assert.equal(execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim(), 'fix/security-20261205');
const root = path.resolve(__dirname, '..');
assert.equal(fs.realpathSync(process.cwd()), fs.realpathSync(root));
const file = path.join(root, 'package-lock.json');
const original = fs.readFileSync(file, 'utf8');
const lock = JSON.parse(original);
const baseline = JSON.parse(execFileSync('git', ['show', 'HEAD:package-lock.json'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
for (const [from, to, version] of [
  ['apps/web/node_modules/next', 'node_modules/next', '16.4.6'],
  ['apps/api/node_modules/@jest/reporters', 'node_modules/@jest/reporters', '30.5.2'],
  ['apps/api/node_modules/istanbul-lib-source-maps', 'node_modules/istanbul-lib-source-maps', '5.0.6'],
]) {
  if (!lock.packages[from]) {
    assert.equal(lock.packages[to]?.version, version, 'Unexpected existing layout');
    continue;
  }
  assert.equal(lock.packages[from]?.version, version);
  for (const key of Object.keys(lock.packages).filter((key) => key === from || key.startsWith(from + '/'))) {
    const target = to + key.slice(from.length);
    assert.equal(lock.packages[target], undefined, 'Refuse to replace an existing package');
    lock.packages[target] = lock.packages[key];
    delete lock.packages[key];
  }
}
const peer = 'apps/web/node_modules/ajv-formats';
assert.equal(baseline.packages[peer].version, '2.1.1');
if (lock.packages[peer]) assert.equal(lock.packages[peer].version, baseline.packages[peer].version);
else lock.packages[peer] = baseline.packages[peer];
for (const key of ['node_modules/@img/sharp-linux-x64', 'node_modules/@img/sharp-libvips-linux-x64']) {
  assert.equal(lock.packages[key].version, baseline.packages[key].version);
  lock.packages[key].libc = baseline.packages[key].libc;
}
// Preserve the existing Windows x64 / Linux x64 Sharp platform lock, unchanged.
// Newly resolved FreeBSD/WebContainers descendants become orphaned on npm 10.
for (const key of Object.keys(lock.packages)) {
  if (key.startsWith('node_modules/@img/') && !baseline.packages[key]) {
    assert.equal(lock.packages[key].optional, true);
    delete lock.packages[key];
  }
}
const wasmRuntime = 'node_modules/@emnapi/runtime';
if (lock.packages[wasmRuntime]) {
  assert.equal(lock.packages[wasmRuntime].optional, true);
  assert.ok(!Object.values(lock.packages).some((entry) =>
    entry.dependencies?.['@emnapi/runtime'] || entry.optionalDependencies?.['@emnapi/runtime']));
  delete lock.packages[wasmRuntime];
}
lock.packages = Object.fromEntries(Object.entries(lock.packages).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
const backup = path.join(root, 'tmp', 't3-layout-before.json');
fs.mkdirSync(path.dirname(backup), { recursive: true });
if (!fs.existsSync(backup)) fs.writeFileSync(backup, original);
fs.writeFileSync(file, JSON.stringify(lock, null, 2) + '\n');
console.log('Reconciled existing nodes, optional peer and Linux metadata. No package version or integrity invented.');
