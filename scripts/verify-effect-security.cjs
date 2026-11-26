const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const { spawnSync } = require("node:child_process");

if (process.argv[2] === "--child") {
  const S = require(process.argv[3]);
  const schema = S.TemplateLiteral(S.String, ":", S.String, ":", S.String, "X");
  const matches = S.is(schema);
  for (const [input, expected] of [
    ["a:b:cX", true],
    ["::X", true],
    ["a:b:c", false],
    ["abcX", false],
    ["line\nb:c:dX", true],
    ["", false],
  ])
    assert.equal(matches(input), expected);
  assert.equal(S.decodeUnknownSync(schema)("a:b:cX"), "a:b:cX");
  assert.equal(S.is(S.TemplateLiteral("user-", S.Number))("user-12"), true);
  const input = ":".repeat(5000);
  const start = performance.now();
  assert.equal(matches(input), false);
  assert.throws(() => S.decodeUnknownSync(schema)(input));
  const elapsedMs = Math.round(performance.now() - start);
  assert.ok(
    elapsedMs < 2000,
    `TemplateLiteral exceeded budget: ${elapsedMs}ms`,
  );
  console.log(
    JSON.stringify({ security: "PASS", inputLength: input.length, elapsedMs }),
  );
} else {
  async function verify() {
    const root = resolve(
      process.env.AUDIT_DEPENDENCY_ROOT || resolve(__dirname, ".."),
    );
    const rootRequire = createRequire(resolve(root, "package.json"));
    const webRequire = createRequire(resolve(root, "apps/web/package.json"));
    const consumers = [
      ["Prisma config", createRequire(rootRequire.resolve("@prisma/config"))],
      [
        "Form resolver",
        createRequire(webRequire.resolve("@hookform/resolvers/effect-ts")),
      ],
    ];
    const baseline = process.argv.includes("--baseline");
    for (const [name, load] of consumers) {
      const version = load("effect/package.json").version;
      if (!baseline) assert.equal(version, "3.22.5");
      console.log(`${name}: effect ${version}`);
    }
    // Bound hostile input in a child, never in the application or test runner.
    const child = spawnSync(
      process.execPath,
      [
        "--max-old-space-size=128",
        __filename,
        "--child",
        consumers[0][1].resolve("effect/Schema"),
      ],
      { encoding: "utf8", timeout: 5000, windowsHide: true },
    );
    if (baseline && child.error?.code === "ETIMEDOUT") {
      console.log(
        "Baseline exceeded the 5 second process budget; child terminated.",
      );
      return;
    }
    if (child.stdout) process.stdout.write(child.stdout);
    assert.ifError(child.error);
    assert.equal(child.status, 0, child.stderr);
    if (baseline) return;

    const { defineConfig } = rootRequire("@prisma/config");
    const config = defineConfig({ schema: "prisma/schema.prisma" });
    assert.equal(config.schema, "prisma/schema.prisma");

    const S = consumers[1][1]("effect/Schema");
    const { effectTsResolver } = webRequire("@hookform/resolvers/effect-ts");
    const resolver = effectTsResolver(
      S.Struct({ name: S.String.pipe(S.minLength(1)) }),
    );
    const options = {
      criteriaMode: "all",
      shouldUseNativeValidation: false,
      fields: {},
    };
    const valid = await resolver({ name: "Fixture" }, {}, options);
    assert.deepEqual(valid.values, { name: "Fixture" });
    assert.deepEqual(valid.errors, {});
    const invalid = await resolver({ name: "" }, {}, options);
    assert.ok(invalid.errors.name?.message);
    assert.deepEqual(invalid.values, {});
    console.log("Consumer contracts: PASS (Prisma config and form resolver)");
  }
  verify().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
