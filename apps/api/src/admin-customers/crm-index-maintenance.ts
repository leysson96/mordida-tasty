import { parseArgs } from "node:util";
import { PrismaClient } from "@prisma/client";
import {
  guestCustomerSqlReady,
  prepareGuestCustomerSql,
} from "./guest-customer-sql-readiness";
import {
  orderCustomerIndexComplete,
  repairOrderCustomerIndex,
} from "../common/order-customer-index";

export async function runCrmIndexMaintenance(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      help: { type: "boolean" },
      apply: { type: "boolean", default: false },
      "check-sql": { type: "boolean", default: false },
      "prepare-sql": { type: "boolean", default: false },
      "expect-host": { type: "string" },
      "expect-database": { type: "string" },
      "batch-size": { type: "string", default: "100" },
      "max-batches": { type: "string", default: "10" },
    },
    strict: true,
    allowPositionals: false,
  });
  if (values.help) {
    console.log(
      "CRM index: --expect-host HOST --expect-database NAME [--apply | --check-sql | --prepare-sql --apply] [--batch-size 1..250] [--max-batches 1..20]. Default: read-only. DATABASE_URL must already be set; no .env loading. Exit 0: complete/ready, 2: pending, 1: error.",
    );
    return 0;
  }
  const batchSize = Number(values["batch-size"]);
  if (values.apply && values["check-sql"])
    throw new Error("SQL check is read-only");
  if (values["prepare-sql"] && (!values.apply || values["check-sql"]))
    throw new Error(
      "SQL preparation requires --apply and cannot be combined with --check-sql",
    );
  const maxBatches = Number(values["max-batches"]);
  if (
    !Number.isInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > 250 ||
    !Number.isInteger(maxBatches) ||
    maxBatches < 1 ||
    maxBatches > 20
  ) {
    throw new Error("Invalid CRM maintenance limits");
  }
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl || !values["expect-host"] || !values["expect-database"]) {
    throw new Error("Explicit database URL and expected target are required");
  }
  const url = new URL(rawUrl);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.hostname !== values["expect-host"] ||
    decodeURIComponent(url.pathname.slice(1)) !== values["expect-database"]
  ) {
    throw new Error("CRM maintenance target mismatch");
  }
  url.searchParams.set("connection_limit", "1");
  const prisma = new PrismaClient({
    datasources: { db: { url: url.href } },
    log: [],
  });
  try {
    const [target] = await prisma.$queryRaw<
      { database: string; schema: string }[]
    >`
      SELECT current_database() AS database, current_schema() AS schema
    `;
    if (
      target?.database !== values["expect-database"] ||
      target.schema !== (url.searchParams.get("schema") || "public")
    ) {
      throw new Error("Connected database does not match expected target");
    }
    if (values["prepare-sql"]) {
      const result = await prepareGuestCustomerSql(prisma);
      console.log(JSON.stringify({ mode: "prepare-sql", ...result }));
      return 0;
    }
    if (values["check-sql"]) {
      const ready = await guestCustomerSqlReady(prisma);
      console.log(
        JSON.stringify({
          mode: "check-sql",
          ready,
          locale: new Intl.Collator().resolvedOptions().locale,
        }),
      );
      return ready ? 0 : 2;
    }
    const result = values.apply
      ? await repairOrderCustomerIndex(prisma, { batchSize, maxBatches })
      : {
          complete: await orderCustomerIndexComplete(prisma),
          inserted: 0,
          batches: 0,
        };
    console.log(
      JSON.stringify({ mode: values.apply ? "apply" : "check", ...result }),
    );
    return result.complete ? 0 : 2;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void runCrmIndexMaintenance(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      // Prisma errors can contain SQL values or URLs; never print them here.
      console.error(
        "CRM index maintenance failed. Check target, migration, credentials and limits. No personal data logged.",
      );
      process.exitCode = 1;
    },
  );
}
