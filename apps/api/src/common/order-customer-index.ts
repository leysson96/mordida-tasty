import { type Order, type PrismaClient } from "@prisma/client";
import {
  normalizeCustomerEmail,
  normalizeCustomerPhone,
  normalizeCustomerPostalCode,
} from "./customer-identifier";

type CustomerFields = Pick<
  Order,
  "customerEmail" | "customerPhone" | "customerName" | "deliveryPostalCode"
>;

export function orderCustomerIndexData(order: CustomerFields) {
  return {
    email: normalizeCustomerEmail(order.customerEmail),
    phone:
      normalizeCustomerPhone(order.customerPhone) ?? order.customerPhone.trim(),
    name: order.customerName.trim(),
    postal: normalizeCustomerPostalCode(order.deliveryPostalCode),
  };
}

// Run explicitly in bounded batches; never on request paths or application boot.
export async function backfillOrderCustomerIndexBatch(
  prisma: PrismaClient,
  batchSize = 100,
): Promise<number> {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 250) {
    throw new RangeError(
      "CRM index batch size must be an integer from 1 to 250",
    );
  }
  return prisma.$transaction(async (tx) => {
    const orders = await tx.$queryRaw<(CustomerFields & { id: string })[]>`
      SELECT o.id, o."customerEmail", o."customerPhone", o."customerName", o."deliveryPostalCode"
      FROM "Order" o
      WHERE NOT EXISTS (SELECT 1 FROM "OrderCustomerIndex" p WHERE p."orderId" = o.id)
      ORDER BY o.id LIMIT ${batchSize} FOR UPDATE OF o SKIP LOCKED
    `;
    if (orders.length === 0) return 0;
    const inserted = await tx.orderCustomerIndex.createMany({
      data: orders.map((order) => ({
        orderId: order.id,
        ...orderCustomerIndexData(order),
      })),
      // Another batch may commit after this statement's snapshot was taken.
      skipDuplicates: true,
    });
    return inserted.count;
  });
}

export async function orderCustomerIndexComplete(
  prisma: PrismaClient,
): Promise<boolean> {
  const [result] = await prisma.$queryRaw<{ complete: boolean }[]>`
    SELECT NOT EXISTS (
      SELECT 1 FROM "Order" o WHERE NOT EXISTS (
        SELECT 1 FROM "OrderCustomerIndex" p WHERE p."orderId" = o.id
      )
    ) AS complete
  `;
  if (!result) throw new Error("Missing CRM index coverage result");
  return result.complete;
}

export async function repairOrderCustomerIndex(
  prisma: PrismaClient,
  options: { batchSize?: number; maxBatches?: number } = {},
) {
  const batchSize = options.batchSize ?? 100;
  const maxBatches = options.maxBatches ?? 10;
  if (
    !Number.isInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > 250 ||
    !Number.isInteger(maxBatches) ||
    maxBatches < 1 ||
    maxBatches > 20
  ) {
    throw new RangeError(
      "CRM maintenance requires batch size 1..250 and max batches 1..20",
    );
  }
  let inserted = 0;
  let batches = 0;
  if (await orderCustomerIndexComplete(prisma)) {
    return { complete: true, inserted, batches };
  }
  for (; batches < maxBatches;) {
    const count = await backfillOrderCustomerIndexBatch(prisma, batchSize);
    batches++;
    inserted += count;
    // Locked rows may remain: stop without spinning and check actual coverage.
    if (count === 0) break;
  }
  return {
    complete: await orderCustomerIndexComplete(prisma),
    inserted,
    batches,
  };
}
