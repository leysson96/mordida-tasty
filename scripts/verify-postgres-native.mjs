import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { directoryBytes } from "./prepare-postgres-native.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configuredBin = process.env.MORDIDA_TEST_PG_BIN;
if (configuredBin && !isAbsolute(configuredBin)) {
  throw new Error(
    "MORDIDA_TEST_PG_BIN must be an absolute executable directory.",
  );
}
const bin =
  configuredBin ?? join(repo, "tmp", "postgres-native", "16.16-2", "bin");
const root = join(repo, "tmp", "postgres-native-tests");
const password = randomBytes(32).toString("hex");
const redact = (value) =>
  String(value || "").replaceAll(password, "[REDACTED]");

function run(file, args, env, cwd, timeout = 60000, capture = true) {
  const result = spawnSync(file, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout,
    windowsHide: true,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "ignore",
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      redact(result.error?.message || result.stdout + result.stderr),
    );
  }
  return redact(result.stdout?.trim());
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function verify() {
  if (process.platform !== "win32")
    throw new Error("This helper is for native Windows only.");
  if (!existsSync(join(bin, "postgres.exe")))
    throw new Error("Prepare the native PostgreSQL runtime first.");
  await mkdir(root, { recursive: true });
  const canonicalRoot = await realpath(root);
  const port = await freePort();
  const work = await mkdtemp(join(root, "fixture-"));
  const data = join(work, "data");
  const pwfile = join(work, "password.tmp");
  const database = "mordida_crm_fixture";
  const user = "mordida_fixture";
  const databaseUrl = `postgresql://${user}:${password}@127.0.0.1:${port}/${database}?schema=public&connection_limit=2`;
  // Do not inherit libpq service files/options that could redirect a connection.
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^PG/i.test(key)),
  );
  const env = {
    ...inherited,
    PGHOST: "127.0.0.1",
    PGHOSTADDR: "127.0.0.1",
    PGPORT: String(port),
    PGUSER: user,
    PGPASSWORD: password,
    PGDATABASE: database,
    DATABASE_URL: databaseUrl,
    DIRECT_URL: databaseUrl,
    PGCONNECT_TIMEOUT: "5",
  };
  const command = (name) => join(bin, `${name}.exe`);
  let safeToRemove = true;
  try {
    await writeFile(pwfile, password + "\n", { flag: "wx", mode: 0o600 });
    run(
      command("initdb"),
      [
        "-D",
        data,
        "--username=" + user,
        "--pwfile=" + pwfile,
        "--auth=scram-sha-256",
        "--encoding=UTF8",
        "--locale=C",
      ],
      env,
      work,
    );
    await unlink(pwfile);
    const options = `-h 127.0.0.1 -p ${port} -c shared_buffers=32MB -c max_connections=10 -c work_mem=2MB -c maintenance_work_mem=16MB -c min_wal_size=32MB -c max_wal_size=128MB`;
    // Detached postgres must not keep Node's capture pipes open on Windows.
    run(
      command("pg_ctl"),
      [
        "-D",
        data,
        "-l",
        join(work, "server.log"),
        "-o",
        options,
        "-w",
        "start",
      ],
      env,
      work,
      30000,
      false,
    );
    run(command("createdb"), [database], env, work);
    const psql = (sql) =>
      run(
        command("psql"),
        ["-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql],
        env,
        work,
      );
    assert.equal(psql("SELECT current_database()"), database);
    assert.equal(psql("SHOW listen_addresses"), "127.0.0.1");
    assert.equal(psql("SHOW shared_buffers"), "32MB");
    assert.equal(psql("SHOW max_connections"), "10");
    const denied = spawnSync(command("psql"), ["-X", "-c", "SELECT 1"], {
      env: { ...env, PGPASSWORD: "intentionally-wrong" },
      cwd: work,
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
    });
    assert.equal(
      denied.status,
      2,
      "Unexpected result from wrong-password probe",
    );
    assert.match(denied.stderr, /password authentication failed/i);
    const migrationOutput = run(
      process.execPath,
      [
        join(repo, "node_modules/prisma/build/index.js"),
        "migrate",
        "deploy",
        "--schema",
        join(repo, "apps/api/prisma/schema.prisma"),
      ],
      env,
      work,
      120000,
    );
    assert.ok(
      Number(
        psql(
          'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL',
        ),
      ) > 0,
    );
    assert.equal(psql('SELECT count(*) FROM "Order"'), "0");
    if (process.argv.includes("--service-pause")) {
      console.log(run(process.execPath, [join(repo, "scripts/verify-service-pause.cjs")], env, work));
    }
    if (process.argv.includes("--crm")) {
      console.log(
        run(
          process.execPath,
          [
            "--expose-gc",
            "--max-old-space-size=256",
            join(repo, "scripts/evaluate-crm-pagination.cjs"),
          ],
          { ...env, MORDIDA_CRM_TEST_CLUSTER: data },
          work,
          180000,
        ),
      );
    }
    if (process.argv.includes("--crm-browser")) {
      console.log(
        run(
          process.execPath,
          [join(repo, "scripts/verify-crm-browser.cjs")],
          { ...env, MORDIDA_CRM_TEST_CLUSTER: data },
          work,
          300000,
        ),
      );
    }
    console.log(
      JSON.stringify({
        database,
        port,
        server: psql("SELECT version()"),
        sharedBuffers: "32MB",
        maxConnections: 10,
        wrongPasswordRejected: true,
        migrations: migrationOutput,
        clusterMiB: Math.round((await directoryBytes(data)) / 1024 ** 2),
        note: "Synthetic local database only; no production connection. Shared buffers are not total RAM.",
      }),
    );
  } catch (error) {
    if (existsSync(join(work, "server.log"))) {
      console.error(redact(await readFile(join(work, "server.log"), "utf8")));
    }
    throw error;
  } finally {
    try {
      if (existsSync(join(data, "postmaster.pid"))) {
        run(
          command("pg_ctl"),
          ["-D", data, "-m", "fast", "-w", "stop"],
          env,
          work,
        );
      }
      if (existsSync(join(data, "postmaster.pid")))
        throw new Error("Test PostgreSQL did not stop.");
      console.log(
        "Temporary PostgreSQL stopped; no Windows service registered.",
      );
    } catch (error) {
      safeToRemove = false;
      console.error(redact(error.message));
      process.exitCode = 1;
    }
    if (existsSync(pwfile)) await unlink(pwfile);
    if (safeToRemove) {
      const canonicalWork = await realpath(work);
      const inside = relative(canonicalRoot, canonicalWork);
      if (!inside || inside.startsWith("..") || isAbsolute(inside))
        throw new Error("Unsafe fixture cleanup path.");
      await rm(canonicalWork, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
      });
    }
  }
}

verify().catch((error) => {
  console.error(redact(error.message));
  process.exitCode = 1;
});
