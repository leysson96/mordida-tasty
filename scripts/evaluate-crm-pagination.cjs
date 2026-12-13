const assert = require("node:assert/strict");
const { realpathSync, mkdirSync, writeFileSync, statSync } = require("node:fs");
const { resolve, relative, isAbsolute } = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  guestCustomerSqlReady,
  prepareGuestCustomerSql,
} = require("../apps/api/dist/src/admin-customers/guest-customer-sql-readiness");
const { PrismaClient, OrderStatus } = require("@prisma/client");
const {
  AdminCustomersService,
} = require("../apps/api/dist/src/admin-customers/admin-customers.service");
const {
  ListAdminCustomersDto,
  CustomerListSource,
  CustomerSortField,
  SortDirection,
  CustomerAccountStatus,
} = require("../apps/api/dist/src/admin-customers/dto/list-admin-customers.dto");
const {
  orderCustomerIndexData,
  backfillOrderCustomerIndexBatch,
  repairOrderCustomerIndex,
} = require("../apps/api/dist/src/common/order-customer-index");
const {
  readGuestCustomerPage,
} = require("../apps/api/dist/src/admin-customers/guest-customer-page");

const root = resolve(__dirname, "..");
for (const path of [
  "admin-customers/admin-customers.service",
  "common/customer-identifier",
  "common/order-customer-index",
  "admin-customers/guest-customer-page",
  "admin-customers/crm-index-maintenance",
  "admin-customers/guest-customer-sql-readiness",
]) {
  assert.ok(
    statSync(resolve(root, `apps/api/dist/src/${path}.js`)).mtimeMs >=
      statSync(resolve(root, `apps/api/src/${path}.ts`)).mtimeMs,
    "Rebuild the API before comparing its compiled service",
  );
}
const url = new URL(process.env.DATABASE_URL || "invalid:");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.username, "mordida_fixture");
assert.equal(url.pathname, "/mordida_crm_fixture");
assert.ok(
  process.env.MORDIDA_CRM_TEST_CLUSTER,
  "Only the native temporary runner may invoke this test",
);
const expectedData = realpathSync(process.env.MORDIDA_CRM_TEST_CLUSTER);
const local = relative(
  realpathSync(resolve(root, "tmp/postgres-native-tests")),
  expectedData,
);
assert.ok(local && !local.startsWith("..") && !isAbsolute(local));
const prisma = new PrismaClient({ datasources: { db: { url: url.href } } });
let baselineGroups = 0;
const baseline = new AdminCustomersService(
  {
    order: {
      groupBy: async (args) => {
        const groups = await prisma.order.groupBy(args);
        baselineGroups = groups.length;
        return groups;
      },
    },
  },
  { get: () => false },
  {},
);
let optimizedFallbacks = 0;
const integrated = new AdminCustomersService(
  {
    $queryRaw: prisma.$queryRaw.bind(prisma),
    order: {
      groupBy: async (args) => {
        optimizedFallbacks++;
        return prisma.order.groupBy(args);
      },
    },
  },
  { get: (key) => key === "CRM_GUEST_SQL_ENABLED" },
  {},
);
const query = (changes) =>
  Object.assign(
    new ListAdminCustomersDto(),
    {
      source: CustomerListSource.GUEST,
    },
    changes,
  );
const canonical = (value) => JSON.parse(JSON.stringify(value));
async function candidate(q) {
  return canonical(await readGuestCustomerPage(prisma, q));
}

let sequence = 0;
function order(fields = {}) {
  const id = "fixture-" + String(++sequence).padStart(8, "0");
  return {
    id,
    orderNumber: id,
    trackingToken: id,
    customerEmail: "guest@example.test",
    customerPhone: "+34611752804",
    customerName: "Invitado",
    deliveryPostalCode: "15001",
    deliveryMethod: "PICKUP",
    paymentMethod: "CARD",
    status: OrderStatus.DELIVERED,
    subtotalCents: 1001,
    discountCents: 0,
    deliveryFeeCents: 0,
    taxCents: 0,
    totalCents: 1001,
    taxRate: "0.00",
    createdAt: new Date("2026-10-01T10:00:00Z"),
    ...fields,
  };
}

async function insert(rows) {
  await prisma.$transaction([
    prisma.order.createMany({ data: rows }),
    prisma.orderCustomerIndex.createMany({
      data: rows.map((row) => ({
        orderId: row.id,
        ...orderCustomerIndexData(row),
      })),
    }),
  ]);
}

async function compare(q) {
  const expected = canonical(await baseline.listCustomers(q));
  const actual = await candidate(q);
  assert.deepEqual(actual, expected, JSON.stringify(q));
  const fallbacksBefore = optimizedFallbacks;
  assert.deepEqual(canonical(await integrated.listCustomers(q)), expected);
  assert.equal(
    optimizedFallbacks,
    fallbacksBefore,
    "Complete index must avoid legacy materialization",
  );
  return actual;
}

async function compareFallback(q) {
  const before = optimizedFallbacks;
  assert.deepEqual(
    canonical(await integrated.listCustomers(q)),
    canonical(await baseline.listCustomers(q)),
  );
  assert.equal(optimizedFallbacks, before + 1);
}

async function measure(operation) {
  global.gc?.();
  const before = process.memoryUsage();
  const start = performance.now();
  const response = await operation();
  const after = process.memoryUsage();
  return {
    response,
    ms: Math.round(performance.now() - start),
    heapDeltaMiB:
      Math.round(((after.heapUsed - before.heapUsed) / 1048576) * 100) / 100,
    rssMiB: Math.round(after.rss / 1048576),
  };
}

async function main() {
  const [identity] =
    await prisma.$queryRaw`SELECT current_database() AS database, current_setting('data_directory') AS data`;
  assert.equal(identity.database, "mordida_crm_fixture");
  assert.equal(realpathSync(identity.data), expectedData);
  assert.equal(await prisma.order.count(), 0, "Fixture DB must start empty");
  await require("./test-crm-index-persistence.cjs")(prisma, order);
  assert.equal(await guestCustomerSqlReady(prisma), false);
  await compareFallback(query({}));
  const locale = new Intl.Collator().resolvedOptions().locale;
  const checkSql = (prepare = false) =>
    spawnSync(
      process.execPath,
      [
        resolve(
          root,
          "apps/api/dist/src/admin-customers/crm-index-maintenance.js",
        ),
        "--expect-host",
        "127.0.0.1",
        "--expect-database",
        "mordida_crm_fixture",
        ...(prepare ? ["--prepare-sql", "--apply"] : ["--check-sql"]),
      ],
      { env: process.env, encoding: "utf8", timeout: 30000 },
    );
  let check = checkSql(true);
  assert.equal(check.status, 0);
  assert.deepEqual(JSON.parse(check.stdout), {
    mode: "prepare-sql",
    ready: true,
    created: 2,
  });
  const concurrentPreparation = await Promise.all([
    prepareGuestCustomerSql(prisma),
    prepareGuestCustomerSql(prisma),
  ]);
  assert.ok(
    concurrentPreparation.every(
      (result) => result.ready && result.created === 0,
    ),
  );
  assert.equal(await guestCustomerSqlReady(prisma), true);
  check = checkSql();
  assert.equal(check.status, 0);
  assert.deepEqual(JSON.parse(check.stdout), {
    mode: "check-sql",
    ready: true,
    locale,
  });
  await prisma.$executeRaw`ALTER COLLATION "crm_guest_key" RENAME TO "crm_guest_key_saved"`;
  await prisma.$executeRaw`CREATE COLLATION "crm_guest_key" (provider = libc, locale = 'C')`;
  assert.equal(await guestCustomerSqlReady(prisma), false);
  await compareFallback(query({}));
  check = checkSql();
  assert.equal(check.status, 2);
  assert.equal(JSON.parse(check.stdout).ready, false);
  assert.equal(
    checkSql(true).status,
    1,
    "Preparation must not replace incompatible definitions",
  );
  assert.equal(await guestCustomerSqlReady(prisma), false);
  await prisma.$executeRaw`DROP COLLATION "crm_guest_key"`;
  await prisma.$executeRaw`ALTER COLLATION "crm_guest_key_saved" RENAME TO "crm_guest_key"`;
  assert.equal(await guestCustomerSqlReady(prisma), true);
  console.log(
    "CRM SQL readiness: PASS (missing, compatible ICU, incompatible provider, service fallback, read-only CLI)",
  );
  let comparisons = 0;
  await compare(query({ page: 99 }));
  comparisons++;
  await insert([
    order({
      customerEmail: " Guest@Example.Test ",
      customerPhone: "611 752 804",
    }),
    order({
      customerPhone: "+34 611 752 804",
      totalCents: 2000,
      createdAt: new Date("2026-10-02T10:00:00Z"),
    }),
    order({
      status: "CANCELLED",
      customerName: "Nombre reciente",
      deliveryPostalCode: "28-001",
      createdAt: new Date("2026-10-03T10:00:00Z"),
    }),
    order({
      status: "CONFIRMED",
      customerName: "Nombre final",
      deliveryPostalCode: "!",
      createdAt: new Date("2026-10-04T10:00:00Z"),
    }),
    ...["Zoe", "\u00f1ora", "nora", "\u00c1lvaro", "ana", "\u00c1vila"].map(
      (name, i) =>
        order({
          customerName: name,
          customerEmail: `name-${i}@example.test`,
        }),
    ),
    order({ customerEmail: "same@example.test", customerPhone: "invalid-a" }),
    order({
      customerEmail: " SAME@example.test ",
      customerPhone: " invalid-a ",
      createdAt: new Date("2026-10-05T10:00:00Z"),
    }),
    order({ customerEmail: "same@example.test", customerPhone: "invalid-b" }),
    order({ customerEmail: "uk@example.test", customerPhone: "+447911123456" }),
    order({
      customerEmail: "deleted+fixture@anonymized.invalid",
      customerPhone: "eliminado",
    }),
    order({ customerEmail: "", customerPhone: " ", deliveryPostalCode: null }),
  ]);
  const user = await prisma.user.create({
    data: {
      name: "Registered fixture",
      email: "registered@example.test",
      passwordHash: "not-a-real-password",
      role: "CLIENTE",
    },
  });
  await insert([
    order({ userId: user.id, customerEmail: "registered@example.test" }),
  ]);
  for (const q of [
    undefined,
    "guest",
    "15-001",
    "611",
    "%",
    "_",
    "' OR 1=1 --",
    "not-found",
  ]) {
    for (const sortBy of Object.values(CustomerSortField)) {
      for (const sortDirection of Object.values(SortDirection)) {
        for (const page of [1, 2, 99]) {
          await compare(query({ q, sortBy, sortDirection, page, pageSize: 3 }));
          comparisons++;
        }
      }
    }
  }
  await compare(query({ status: CustomerAccountStatus.DISABLED }));
  comparisons++;
  // A registered order does not belong to guest coverage.
  await prisma.orderCustomerIndex.deleteMany({
    where: { order: { userId: user.id } },
  });
  await compare(query({}));
  comparisons++;
  const guest = await prisma.order.findFirstOrThrow({
    where: { userId: null },
    orderBy: { id: "asc" },
  });
  await prisma.orderCustomerIndex.delete({ where: { orderId: guest.id } });
  assert.equal(await candidate(query({})), null);
  assert.equal(await candidate(query({ q: "not-found" })), null);
  await compareFallback(query({}));
  await compareFallback(query({ q: "not-found" }));
  await compare(query({ status: CustomerAccountStatus.DISABLED }));
  comparisons++;
  assert.equal(await backfillOrderCustomerIndexBatch(prisma), 2);
  await compare(query({}));
  comparisons++;
  await prisma.order.update({
    where: { id: guest.id },
    data: {
      customerEmail: "deleted+coverage@anonymized.invalid",
      customerName: "Cliente eliminado",
      customerPhone: "eliminado",
      deliveryPostalCode: null,
    },
  });
  assert.notEqual(
    await candidate(query({})),
    null,
    "Canonical anonymization keeps guest coverage complete",
  );
  assert.equal(await backfillOrderCustomerIndexBatch(prisma), 0);
  await compare(query({}));
  comparisons++;
  const historical = order({ customerEmail: "unindexed@example.test" });
  await prisma.order.create({ data: historical });
  assert.equal(await candidate(query({})), null);
  await compareFallback(query({}));
  await prisma.order.delete({ where: { id: historical.id } });
  await compare(query({}));
  comparisons++;
  console.log(
    "CRM coverage: PASS (missing, filtered, registered, anonymized, repaired, deleted)",
  );
  // Approved policy: ID is only a deterministic tie breaker, not a timestamp.
  const tied = [
    order({
      customerEmail: "tied-client@example.test",
      customerName: "Nombre primero",
      deliveryPostalCode: "15001",
    }),
    order({
      customerEmail: "tied-client@example.test",
      customerName: "Nombre segundo",
      deliveryPostalCode: "28001",
    }),
    order({
      customerEmail: "tied-client@example.test",
      customerName: "Nombre elegido",
      deliveryPostalCode: "!",
    }),
  ];
  const independent = order({
    customerEmail: "separate-client@example.test",
    customerName: "Nombre elegido",
    deliveryPostalCode: "28001",
  });
  let tieChecks = 0;
  for (const sequence of [tied, [...tied].reverse()]) {
    await prisma.order.deleteMany();
    await insert([...sequence, independent]);
    const originals = canonical(
      await prisma.order.findMany({ orderBy: { id: "asc" } }),
    );
    for (const sortBy of Object.values(CustomerSortField)) {
      for (const sortDirection of Object.values(SortDirection)) {
        const q = query({
          q: "tied-client@example.test",
          sortBy,
          sortDirection,
        });
        const first = canonical(await integrated.listCustomers(q));
        assert.equal(first.pagination.total, 1);
        assert.equal(first.items[0].name, "Nombre elegido");
        assert.equal(
          first.items[0].postalCode,
          "28001",
          "latest valid postal is independent of latest name",
        );
        assert.equal(first.items[0].deliveredOrders, 3);
        assert.equal(first.items[0].totalSpentCents, 3003);
        for (let repeat = 0; repeat < 3; repeat++) {
          assert.deepEqual(canonical(await integrated.listCustomers(q)), first);
          tieChecks++;
        }
      }
    }
    assert.equal(
      (await integrated.listCustomers(query({}))).pagination.total,
      2,
    );
    assert.deepEqual(
      canonical(await prisma.order.findMany({ orderBy: { id: "asc" } })),
      originals,
      "CRM reads must not mutate orders, addresses or contact data",
    );
  }
  console.log(
    `CRM ties: PASS (${tieChecks} repeated checks, reverse insertion, separate identities, original orders unchanged)`,
  );
  const volumes = [];
  for (const count of [1000, 10000]) {
    await prisma.order.deleteMany(); // This DB was verified above and belongs exclusively to this test.
    for (let start = 0; start < count; start += 250) {
      const rows = [];
      for (let i = start; i < Math.min(start + 250, count); i++) {
        const fields = {
          customerEmail: `volume-${String(i).padStart(5, "0")}@example.test`,
          customerName: `Cliente ${String(i).padStart(5, "0")}`,
        };
        rows.push(
          order(fields),
          order({
            ...fields,
            status: "CANCELLED",
            createdAt: new Date("2026-10-02T10:00:00Z"),
          }),
        );
      }
      await insert(rows);
    }
    await prisma.orderCustomerIndex.deleteMany();
    const maintenanceStarted = performance.now();
    let maintenanceRuns = 0;
    let inserted = 0;
    let complete = false;
    for (
      let attempt = 0;
      attempt < Math.ceil((count * 2) / 5000) + 1;
      attempt++
    ) {
      const progress = await repairOrderCustomerIndex(prisma, {
        batchSize: 250,
        maxBatches: 20,
      });
      maintenanceRuns++;
      inserted += progress.inserted;
      if (progress.complete) {
        complete = true;
        break;
      }
    }
    assert.equal(complete, true);
    assert.equal(inserted, count * 2);
    const maintenance = {
      inserted,
      batchSize: 250,
      maxBatches: 20,
      runs: maintenanceRuns,
      elapsedMs: Math.round(performance.now() - maintenanceStarted),
    };
    const q = query({ sortBy: CustomerSortField.NAME, page: 2, pageSize: 25 });
    const runs = [];
    for (let iteration = 0; iteration < 10; iteration++) {
      let legacy;
      let optimized;
      if (iteration % 2 === 0) {
        legacy = await measure(() => baseline.listCustomers(q));
        optimized = await measure(async () =>
          canonical(await integrated.listCustomers(q)),
        );
      } else {
        optimized = await measure(async () =>
          canonical(await integrated.listCustomers(q)),
        );
        legacy = await measure(() => baseline.listCustomers(q));
      }
      assert.deepEqual(optimized.response, canonical(legacy.response));
      assert.equal(optimized.response.pagination.total, count);
      assert.equal(optimized.response.items.length, 25);
      runs.push({
        legacyMs: legacy.ms,
        candidateMs: optimized.ms,
        legacyHeapDeltaMiB: legacy.heapDeltaMiB,
        candidateHeapDeltaMiB: optimized.heapDeltaMiB,
        legacyRssMiB: legacy.rssMiB,
        candidateRssMiB: optimized.rssMiB,
      });
    }
    const p95 = (key) =>
      runs.map((run) => run[key]).sort((a, b) => a - b)[
        Math.ceil(runs.length * 0.95) - 1
      ];
    volumes.push({
      identities: count,
      orders: count * 2,
      legacyMaterializedGroups: baselineGroups,
      candidateReturnedItems: 25,
      samples: runs.length,
      maintenance,
      legacyP95Ms: p95("legacyMs"),
      candidateP95Ms: p95("candidateMs"),
      runs,
    });
  }
  const report = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    crmPrototype: "PASS",
    indexPersistence: "PASS",
    indexCoverage: "PASS",
    maintenanceCli: "PASS",
    serviceIntegration: "PASS",
    sqlReadiness: "PASS",
    comparisons,
    tieChecks,
    locale,
    volumes,
    pending: [
      "Production activation after approval and target preflight",
      "Render collation readiness",
    ],
    limits:
      "Ten sequential samples per volume, alternating order in one Node process. RSS is not a peak or Render memory. Integrated service measured with local flag enabled; production flag defaults off. Collations created only in fixture.",
  };
  const output = resolve(root, "tmp/crm-pagination-results");
  mkdirSync(output, { recursive: true });
  const reportFile = resolve(output, `${Date.now()}.json`);
  writeFileSync(reportFile, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, reportFile }));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
