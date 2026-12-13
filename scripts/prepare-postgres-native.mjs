import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  access,
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  statfs,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawnSync } from "node:child_process";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(repo, "tmp", "postgres-native");
const target = join(root, "16.16-2");
const url =
  "https://get.enterprisedb.com/postgresql/postgresql-16.16-2-windows-x64-binaries.zip";
// Published by EDB at the same URL with suffix .sha256; verify before extraction.
const expectedHash =
  "add1de261b150e6923266abee293f05050795e73f5356158aee4221a2170c073";

export async function directoryBytes(dir) {
  let bytes = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) bytes += await directoryBytes(path);
    else if (entry.isFile()) bytes += (await stat(path)).size;
  }
  return bytes;
}

async function prepare() {
  if (process.platform !== "win32")
    throw new Error("This helper is for native Windows only.");
  if (!process.argv.includes("--download"))
    throw new Error("Use --download after approving the 361 MiB EDB download.");
  await mkdir(root, { recursive: true });
  try {
    await access(target);
    throw new Error(
      `Runtime already exists at ${target}; it will not be overwritten.`,
    );
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const capacity = await statfs(root);
  if (capacity.bavail * capacity.bsize < 1024 ** 3)
    throw new Error("At least 1 GiB of free temporary space is required.");
  const stage = await mkdtemp(join(root, "download-"));
  const canonicalRoot = await realpath(root);
  try {
    const archive = join(stage, "postgres.zip");
    const response = await fetch(url, { signal: AbortSignal.timeout(300000) });
    if (!response.ok || !response.body)
      throw new Error(`Download HTTP ${response.status}`);
    await pipeline(
      Readable.fromWeb(response.body),
      createWriteStream(archive, { flags: "wx" }),
    );
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    if (hash.digest("hex") !== expectedHash)
      throw new Error("EDB archive SHA-256 mismatch.");
    const extracted = spawnSync(
      "tar.exe",
      ["-xf", archive, "-C", stage, "pgsql/bin", "pgsql/lib", "pgsql/share"],
      { encoding: "utf8", windowsHide: true, timeout: 120000 },
    );
    if (extracted.error || extracted.status !== 0)
      throw new Error(extracted.error?.message || extracted.stderr);
    const binary = join(stage, "pgsql", "bin", "postgres.exe");
    const version = spawnSync(binary, ["--version"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
    });
    if (version.status !== 0 || !version.stdout.includes("16.16"))
      throw new Error("PostgreSQL binary version check failed.");
    await rename(join(stage, "pgsql"), target);
    console.log(
      JSON.stringify({
        version: version.stdout.trim(),
        runtime: target,
        runtimeMiB: Math.round((await directoryBytes(target)) / 1024 ** 2),
        sha256: expectedHash,
      }),
    );
  } finally {
    const canonicalStage = await realpath(stage);
    const inside = relative(canonicalRoot, canonicalStage);
    if (!inside || inside.startsWith("..") || isAbsolute(inside))
      throw new Error("Unsafe temporary cleanup path.");
    await rm(canonicalStage, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  prepare().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
