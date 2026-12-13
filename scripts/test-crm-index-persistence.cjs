const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");
const {
  orderCustomerIndexData,
  backfillOrderCustomerIndexBatch,
} = require("../apps/api/dist/src/common/order-customer-index");

// Invoked only after evaluate-crm-pagination has verified the temporary cluster.
module.exports = async function testIndexPersistence(prisma, order) {
  const rolledBack = order();
  await assert.rejects(
    prisma.$transaction(async (tx) => {
      await tx.order.create({
        data: {
          ...rolledBack,
          customerIndex: { create: orderCustomerIndexData(rolledBack) },
        },
      });
      throw new Error("fixture creation rollback");
    }),
    /fixture creation rollback/,
  );
  assert.equal(await prisma.order.count(), 0);
  assert.equal(await prisma.orderCustomerIndex.count(), 0);
  const before = order({ customerEmail: " Guest@Example.Test " });
  const created = await prisma.order.create({
    data: {
      ...before,
      customerIndex: { create: orderCustomerIndexData(before) },
    },
  });
  assert.equal(Object.hasOwn(created, "customerIndex"), false);
  const index = () =>
    prisma.orderCustomerIndex.findUnique({ where: { orderId: before.id } });
  assert.equal((await index()).email, "guest@example.test");
  assert.equal(await backfillOrderCustomerIndexBatch(prisma), 0);
  await prisma.order.update({
    where: { id: before.id },
    data: { status: "CANCELLED" },
  });
  assert.ok(
    await index(),
    "financial/status changes must not invalidate identity",
  );

  await assert.rejects(
    prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: before.id },
        data: { customerEmail: "changed@example.test" },
      });
      assert.equal(await tx.orderCustomerIndex.count(), 0);
      throw new Error("fixture rollback");
    }),
    /fixture rollback/,
  );
  assert.equal((await index()).email, "guest@example.test");

  await assert.rejects(
    prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: before.id },
        data: {
          userId: null,
          customerEmail: "deleted+rollback@anonymized.invalid",
          customerName: "Cliente eliminado",
          customerPhone: "eliminado",
          deliveryPostalCode: null,
        },
      });
      assert.equal(
        (
          await tx.orderCustomerIndex.findUnique({
            where: { orderId: before.id },
          })
        ).email,
        "deleted+rollback@anonymized.invalid",
      );
      throw new Error("anonymous projection rollback");
    }),
    /anonymous projection rollback/,
  );
  assert.equal((await index()).email, "guest@example.test");

  for (const data of [
    { customerEmail: "deleted+fixture@anonymized.invalid" },
    { customerPhone: "eliminado" },
    { customerName: "Cliente eliminado" },
    { deliveryPostalCode: null },
  ]) {
    await prisma.order.update({ where: { id: before.id }, data });
    const anonymous = Object.hasOwn(data, "deliveryPostalCode");
    if (!anonymous)
      assert.equal(
        await index(),
        null,
        "changed PII must be removed atomically",
      );
    else assert.equal((await index()).phone, "eliminado");
    assert.equal(
      await backfillOrderCustomerIndexBatch(prisma, 1),
      anonymous ? 0 : 1,
    );
    assert.equal(await backfillOrderCustomerIndexBatch(prisma, 1), 0);
  }
  assert.deepEqual(await index(), {
    orderId: before.id,
    email: "deleted+fixture@anonymized.invalid",
    phone: "eliminado",
    name: "Cliente eliminado",
    postal: null,
  });

  // Privacy owns the row first: backfill must skip it, then read the new values.
  let release;
  let locked;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const ready = new Promise((resolve) => {
    locked = resolve;
  });
  const privacy = prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: before.id },
      data: { customerEmail: "deleted+second@anonymized.invalid" },
    });
    locked();
    await gate;
  });
  try {
    await ready;
    assert.equal(await backfillOrderCustomerIndexBatch(prisma, 1), 0);
  } finally {
    release();
    await privacy;
  }
  assert.equal(await backfillOrderCustomerIndexBatch(prisma, 1), 0);
  assert.equal((await index()).email, "deleted+second@anonymized.invalid");

  // Backfill owns the row first: privacy atomically replaces its copy with anonymous values.
  await prisma.orderCustomerIndex.deleteMany();
  let releaseBackfill;
  let backfillLocked;
  const gate2 = new Promise((resolve) => {
    releaseBackfill = resolve;
  });
  const ready2 = new Promise((resolve) => {
    backfillLocked = resolve;
  });
  const writer = prisma.$transaction(async (tx) => {
    const [row] =
      await tx.$queryRaw`SELECT * FROM "Order" WHERE id = ${before.id} FOR UPDATE`;
    await tx.orderCustomerIndex.create({
      data: { orderId: row.id, ...orderCustomerIndexData(row) },
    });
    backfillLocked();
    await gate2;
  });
  await ready2;
  const update = prisma.order
    .update({
      where: { id: before.id },
      data: { customerEmail: "deleted+final@anonymized.invalid" },
    })
    .then(() => undefined);
  releaseBackfill();
  await Promise.all([writer, update]);
  assert.equal((await index()).email, "deleted+final@anonymized.invalid");
  assert.equal(await backfillOrderCustomerIndexBatch(prisma), 0);
  assert.equal((await index()).email, "deleted+final@anonymized.invalid");
  await prisma.order.delete({ where: { id: before.id } });
  assert.equal(await index(), null, "deleting an order must cascade");

  await prisma.order.createMany({ data: [order(), order(), order()] });
  assert.equal(await backfillOrderCustomerIndexBatch(prisma, 2), 2);
  assert.equal(await backfillOrderCustomerIndexBatch(prisma, 2), 1);
  assert.equal(await backfillOrderCustomerIndexBatch(prisma, 2), 0);
  await prisma.orderCustomerIndex.deleteMany();
  const simultaneous = await Promise.all([
    backfillOrderCustomerIndexBatch(prisma, 2),
    backfillOrderCustomerIndexBatch(prisma, 2),
  ]);
  assert.equal(
    simultaneous.reduce((sum, count) => sum + count, 0),
    3,
  );
  assert.equal(await prisma.orderCustomerIndex.count(), 3);
  await prisma.order.deleteMany();
  assert.equal(await prisma.orderCustomerIndex.count(), 0);
  await prisma.order.createMany({ data: [order(), order(), order()] });
  const command = resolve(
    __dirname,
    "../apps/api/dist/src/admin-customers/crm-index-maintenance.js",
  );
  const target = [
    "--expect-host",
    "127.0.0.1",
    "--expect-database",
    "mordida_crm_fixture",
  ];
  const run = (args, expectedCode) => {
    const result = spawnSync(process.execPath, [command, ...args], {
      env: process.env,
      encoding: "utf8",
      timeout: 30000,
    });
    assert.equal(result.error, undefined);
    assert.equal(
      result.status,
      expectedCode,
      "Unexpected maintenance CLI exit status",
    );
    assert.equal(
      (result.stdout + result.stderr).includes(process.env.DATABASE_URL),
      false,
    );
    assert.equal(
      (result.stdout + result.stderr).includes("example.test"),
      false,
    );
    return result.stdout.trim();
  };
  run(["--help"], 0);
  run(["--apply"], 1);
  run([...target, "--prepare-sql"], 1);
  run([...target, "--apply", "--check-sql"], 1);
  assert.equal(JSON.parse(run([...target, "--check-sql"], 2)).ready, false);
  run(
    [
      "--expect-host",
      "wrong.invalid",
      "--expect-database",
      "mordida_crm_fixture",
      "--apply",
    ],
    1,
  );
  run([...target, "--apply", "--max-batches", "21"], 1);
  assert.equal(await prisma.orderCustomerIndex.count(), 0);
  assert.deepEqual(JSON.parse(run(target, 2)), {
    mode: "check",
    complete: false,
    inserted: 0,
    batches: 0,
  });
  assert.equal(
    await prisma.orderCustomerIndex.count(),
    0,
    "default mode must not write",
  );
  assert.deepEqual(
    JSON.parse(
      run([...target, "--apply", "--batch-size", "1", "--max-batches", "1"], 2),
    ),
    { mode: "apply", complete: false, inserted: 1, batches: 1 },
  );
  assert.deepEqual(
    JSON.parse(
      run([...target, "--apply", "--batch-size", "1", "--max-batches", "2"], 0),
    ),
    { mode: "apply", complete: true, inserted: 2, batches: 2 },
  );
  assert.deepEqual(JSON.parse(run([...target, "--apply"], 0)), {
    mode: "apply",
    complete: true,
    inserted: 0,
    batches: 0,
  });
  assert.equal(JSON.parse(run(target, 0)).complete, true);
  await prisma.order.deleteMany();
  console.log(
    "CRM maintenance CLI: PASS (read-only default, target guard, limits, resumability, idempotency)",
  );
  console.log(
    "CRM index persistence: PASS (atomic writes, privacy invalidation, rollback, locks, batches, cascade)",
  );
};
