const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');

const apiRequire = createRequire(path.resolve(__dirname, '../apps/api/package.json'));
const transformRequire = createRequire(apiRequire.resolve('@jest/transform/package.json'));
const pluginRequire = createRequire(transformRequire.resolve('babel-plugin-istanbul/package.json'));
const excludeRequire = createRequire(pluginRequire.resolve('test-exclude/package.json'));
const TestExclude = pluginRequire('test-exclude');
assert.equal(excludeRequire('glob/package.json').version, '15.0.3');
assert.equal(excludeRequire('minimatch/package.json').version, '11.0.12');
const temporaryRoot = fs.realpathSync(os.tmpdir());
const fixture = fs.mkdtempSync(path.join(temporaryRoot, 'mordida-coverage-'));

(async () => {
  for (const file of ['src/app.ts', 'src/util.js', 'src/app.spec.ts', 'test/helper.ts', 'node_modules/fixture/index.js']) {
    const target = path.join(fixture, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'export const value = 1;');
  }
  const options = { cwd: fixture, include: ['src/**/*'], exclude: ['**/*.spec.ts'],
    extension: ['.ts', '.js'], excludeNodeModules: true };
  const exclude = new TestExclude(options);
  assert.equal(exclude.shouldInstrument(path.join(fixture, 'src/app.ts')), true);
  assert.equal(exclude.shouldInstrument(path.join(fixture, 'src/app.spec.ts')), false);
  assert.equal(exclude.shouldInstrument(path.join(fixture, 'node_modules/fixture/index.js')), false);
  const normalize = (values) => values.map((value) => value.replaceAll('\\', '/')).sort();
  assert.deepEqual(normalize(exclude.globSync(fixture)), ['src/app.ts', 'src/util.js']);
  assert.deepEqual(normalize(await exclude.glob(fixture)), ['src/app.ts', 'src/util.js']);
  const { transformSync } = transformRequire('@babel/core');
  const plugin = transformRequire.resolve('babel-plugin-istanbul');
  for (const [file, instrumented] of [['src/util.js', true], ['src/app.spec.ts', false]]) {
    const result = transformSync('export const value = 1;', {
      filename: path.join(fixture, file), configFile: false, babelrc: false,
      plugins: [[plugin, options]],
    });
    assert.equal(result.code.includes('__coverage__'), instrumented);
  }
  console.log('Coverage consumer: PASS (sync/async selection and Babel instrumentation/exclusion).');
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  const inside = path.relative(temporaryRoot, fs.realpathSync(fixture));
  assert.ok(inside.startsWith('mordida-coverage-') && !inside.includes('..') && !path.isAbsolute(inside));
  fs.rmSync(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
