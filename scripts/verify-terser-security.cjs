const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');

const root = process.env.AUDIT_DEPENDENCY_ROOT || resolve(__dirname, '..');
const localRequire = createRequire(resolve(root, 'package.json'));
if (!process.argv.includes('--probe')) {
  assert.equal(localRequire('terser/package.json').version, '5.51.4');
}
(async () => {
  const marker = 'SYNTHETIC_SOURCE_NOT_A_SECRET';
  const source = `// ${marker}\nfunction square(x) { return x * x; } console.log(square(3));`;
  const { minify } = localRequire('terser');
  const first = await minify({ 'fixture.js': source }, {
    compress: false, mangle: false,
    sourceMap: { filename: 'intermediate.js', includeSources: true },
  });
  assert.ok(JSON.parse(first.map).sourcesContent.join('').includes(marker));
  const second = await minify({ 'intermediate.js': first.code }, {
    sourceMap: { content: first.map, includeSources: false },
  });
  const map = JSON.parse(second.map);
  assert.ok(!map.sourcesContent || map.sourcesContent.every((value) => value === null));
  assert.equal(second.map.includes(marker), false);
  assert.ok(map.mappings.length > 0);
  console.log('terser input source map: PASS (includeSources:false removes embedded source).');
})().catch((error) => { console.error(error); process.exitCode = 1; });
