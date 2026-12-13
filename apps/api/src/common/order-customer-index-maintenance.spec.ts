import { type PrismaClient } from "@prisma/client";
import { repairOrderCustomerIndex } from "./order-customer-index";

describe("bounded CRM index maintenance", () => {
  const source = {
    id: "order-1",
    customerName: "Test",
    customerEmail: "a@example.test",
    customerPhone: "invalid",
    deliveryPostalCode: null,
  };
  function fixture(complete: boolean, inserted = 1) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([source]),
      orderCustomerIndex: {
        createMany: jest.fn().mockResolvedValue({ count: inserted }),
      },
    };
    const db = {
      $queryRaw: jest.fn().mockResolvedValue([{ complete }]),
      $transaction: jest.fn((callback) => callback(tx)),
    };
    return { tx, db, prisma: db as unknown as PrismaClient };
  }

  it("does not write when coverage is already complete", async () => {
    const { prisma, db } = fixture(true);
    await expect(repairOrderCustomerIndex(prisma)).resolves.toEqual({
      complete: true,
      inserted: 0,
      batches: 0,
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("stops at the explicit batch limit without claiming completion", async () => {
    const { prisma, db } = fixture(false);
    await expect(
      repairOrderCustomerIndex(prisma, { maxBatches: 2 }),
    ).resolves.toEqual({ complete: false, inserted: 2, batches: 2 });
    expect(db.$transaction).toHaveBeenCalledTimes(2);
  });

  it("stops on no progress but checks coverage instead of assuming success", async () => {
    const { prisma, db } = fixture(false, 0);
    await expect(repairOrderCustomerIndex(prisma)).resolves.toEqual({
      complete: false,
      inserted: 0,
      batches: 1,
    });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("reports success only after the final coverage query", async () => {
    const { prisma, db } = fixture(false);
    db.$queryRaw
      .mockResolvedValueOnce([{ complete: false }])
      .mockResolvedValueOnce([{ complete: true }]);
    await expect(
      repairOrderCustomerIndex(prisma, { maxBatches: 1 }),
    ).resolves.toEqual({ complete: true, inserted: 1, batches: 1 });
  });

  it.each([
    { maxBatches: 0 },
    { maxBatches: 21 },
    { maxBatches: 1.5 },
    { batchSize: 251 },
    { batchSize: NaN },
  ])("rejects invalid limits %j before connecting", async (options) => {
    const { prisma, db } = fixture(false);
    await expect(repairOrderCustomerIndex(prisma, options)).rejects.toThrow(
      RangeError,
    );
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
