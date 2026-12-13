import { type PrismaClient } from "@prisma/client";
import {
  backfillOrderCustomerIndexBatch,
  orderCustomerIndexData,
} from "./order-customer-index";

describe("order customer index", () => {
  const source = {
    customerEmail: " Guest@Example.test ",
    customerPhone: "611 752 804",
    customerName: " Ana ",
    deliveryPostalCode: "15-001",
  };

  it("preserves the CRM normalization contract", () => {
    expect(orderCustomerIndexData(source)).toEqual({
      email: "guest@example.test",
      phone: "+34611752804",
      name: "Ana",
      postal: "15001",
    });
    expect(
      orderCustomerIndexData({
        ...source,
        customerPhone: " eliminado ",
        deliveryPostalCode: null,
      }),
    ).toEqual(expect.objectContaining({ phone: "eliminado", postal: null }));
  });

  it.each([0, -1, 251, 1.5, NaN, Infinity])(
    "rejects invalid batch size %s before touching the database",
    async (size) => {
      const $transaction = jest.fn();
      await expect(
        backfillOrderCustomerIndexBatch(
          { $transaction } as unknown as PrismaClient,
          size,
        ),
      ).rejects.toThrow(RangeError);
      expect($transaction).not.toHaveBeenCalled();
    },
  );

  it("normalizes only the locked batch inside its transaction", async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: "order-1", ...source }]),
      orderCustomerIndex: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const $transaction = jest.fn((callback) => callback(tx));
    await expect(
      backfillOrderCustomerIndexBatch(
        { $transaction } as unknown as PrismaClient,
        1,
      ),
    ).resolves.toBe(1);
    expect(tx.orderCustomerIndex.createMany).toHaveBeenCalledWith({
      data: [{ orderId: "order-1", ...orderCustomerIndexData(source) }],
      skipDuplicates: true,
    });
    expect(tx.$queryRaw.mock.calls[0][0].join("?")).toContain("SKIP LOCKED");
    expect(tx.$queryRaw.mock.calls[0][1]).toBe(1);
  });

  it("does not write when the batch is empty", async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      orderCustomerIndex: { createMany: jest.fn() },
    };
    const $transaction = jest.fn((callback) => callback(tx));
    await expect(
      backfillOrderCustomerIndexBatch({
        $transaction,
      } as unknown as PrismaClient),
    ).resolves.toBe(0);
    expect(tx.orderCustomerIndex.createMany).not.toHaveBeenCalled();
  });
});
