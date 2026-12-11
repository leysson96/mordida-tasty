const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

const root = process.env.AUDIT_DEPENDENCY_ROOT || resolve(__dirname, '..');
const rootRequire = createRequire(resolve(root, 'apps/api/package.json'));
const cliRequire = createRequire(rootRequire.resolve('@nestjs/cli/package.json'));
const parserRequire = createRequire(rootRequire.resolve('@typescript-eslint/parser/package.json'));
const consumers = [
  ['glob', createRequire(cliRequire.resolve('glob/package.json'))],
  ['@typescript-eslint/typescript-estree', createRequire(parserRequire.resolve('@typescript-eslint/typescript-estree/package.json'))],
];

if (process.argv[2] === 'stress') {
  const r = consumers[0][1];
  const { Minimatch } = r('minimatch');
  for (const length of [4, 8, 12, 16]) {
    const pattern = '**/../'.repeat(length) + '*.ts';
    const started = performance.now();
    const matcher = new Minimatch(pattern, { optimizationLevel: 2 });
    matcher.match('src/a.ts');
    console.log(JSON.stringify({ length, ms: Math.round(performance.now() - started), expansions: matcher.globParts.length }));
    assert.ok(matcher.globParts.length <= 1000, 'Pattern expansion exceeds the audit bound');
  }
} else {
  for (const [consumer, r] of consumers) {
    const { minimatch, Minimatch, escape } = r('minimatch');
    const expectedVersion = '11.0.12';
    assert.equal(r('minimatch/package.json').version, expectedVersion);
    for (const [file, pattern, options, expected] of [
      ['src/a.ts', '**/*.ts', {}, true],
      ['src/a.js', '**/*.ts', {}, false],
      ['src/.hidden.ts', '**/*.ts', {}, false],
      ['src/.hidden.ts', '**/*.ts', { dot: true }, true],
      ['src/a.ts', '**/*.{ts,tsx}', {}, true],
      ['src/a.ts', '!**/*.js', {}, true],
      ['C:/repo/src/a.ts', 'C:/repo/**/*.ts', { platform: 'win32' }, true],
      ['__proto__', '__proto__', {}, true],
      ['constructor', 'constructor', {}, true],
    ]) {
      assert.equal(minimatch(file, pattern, options), expected);
      assert.equal(new Minimatch(pattern, options).match(file), expected);
    }
    for (const [literal, nonliteral] of [
      ['literal{a,b}.txt', 'literala.txt'],
      ['literal*.txt', 'literalX.txt'],
      ['literal[ab].txt', 'literala.txt'],
    ]) {
      const escaped = escape(literal, { magicalBraces: true });
      assert.equal(minimatch(literal, escaped), true);
      assert.equal(minimatch(nonliteral, escaped), false);
    }
    const longPattern = new Array(2000).fill('*').join('/');
    assert.equal(new Minimatch(longPattern).match(new Array(2000).fill('a').join('/')), true);
    console.log(consumer + ': patched API, literal escaping and bounded wildcard corpus PASS');
  }
  const legacyRequire = createRequire(rootRequire.resolve('eslint/package.json'));
  assert.equal(typeof legacyRequire('minimatch'), 'function');
  console.log('Legacy callable API preserved; version ' + legacyRequire('minimatch/package.json').version + '. Advisory status is checked separately with npm audit.');
  const glob = cliRequire('glob');
  assert.ok(glob.globSync('apps/api/src/**/*.spec.ts', { cwd: root }).length >= 32);
  const child = spawnSync(process.execPath, ['--max-old-space-size=128', __filename, 'stress'], {
    cwd: root, encoding: 'utf8', timeout: 5000, windowsHide: true,
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  process.stdout.write(child.stdout);
}
